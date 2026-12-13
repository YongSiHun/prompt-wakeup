use super::{cli_error, process, workspace_context};
use crate::{
    ai_cli::LaunchMode,
    models::{AgentRole, CliTarget, ScheduleAgent, ScheduleInput},
    security::require,
    storage::{err, Result},
};
use serde::Deserialize;
use std::{
    collections::{HashMap, HashSet},
    fs::File,
    io::{self, Read, Seek, Write},
    path::Path,
    thread,
};

const MAX_TASKS: usize = 30;
const MAX_CONCURRENT_TASKS: usize = 4;
const MAX_PLAN_BYTES: u64 = 4 * 1024 * 1024;
const PLANNER_INSTRUCTIONS: &str = r#"You are the planner for a scheduled AI orchestration. Return a text plan without performing tasks, invoking tools, or changing any files.
Return only a JSON object in this shape:
{"tasks":[{"id":"analyze","agent":1,"prompt":"A concrete assignment","depends_on":[]},{"id":"verify","agent":2,"prompt":"Verify the analysis","depends_on":["analyze"]}]}

Use agent numbers to assign work to workers according to the user's instructions and agent nicknames.
The orchestrator may combine worker results when the user asks for a combined deliverable.
Use task IDs in depends_on when an assignment requires earlier results. Independent tasks may run at the same time.
Order tasks that might edit the same files using dependencies.
Use 1 to 30 tasks. Give every task a unique ASCII ID, an existing agent number, and a self-contained assignment.
"#;

#[derive(Deserialize)]
struct Plan {
    tasks: Vec<Task>,
}

#[derive(Deserialize)]
struct Task {
    id: String,
    agent: usize,
    prompt: String,
    #[serde(default)]
    depends_on: Vec<String>,
}

type Responses<'a> = HashMap<&'a str, File>;

struct TaskRun {
    log: File,
    response: File,
    outcome: Result<Option<i32>>,
}

struct Orchestration<'a> {
    agents: Vec<&'a ScheduleAgent>,
    workspace: &'a CliTarget,
    log: &'a File,
    scratch: &'a Path,
    user_request: &'a str,
}

pub(super) fn execute(input: &ScheduleInput, output: &File, scratch: &Path) -> Result<Option<i32>> {
    Orchestration {
        agents: input.agents()?.collect(),
        workspace: input.target.cli()?,
        log: output,
        scratch,
        user_request: &input.prompt,
    }
    .run()
}

impl Orchestration<'_> {
    fn run(&self) -> Result<Option<i32>> {
        let mut plan_output = tempfile::tempfile_in(self.scratch).map_err(err)?;
        let leader = self
            .agents
            .iter()
            .find(|agent| agent.role == Some(AgentRole::Orchestrator))
            .ok_or("오케스트레이터를 찾을 수 없습니다.")?;
        let planner = self.workspace.for_agent(leader);
        writeln!(
            &*self.log,
            "── 오케스트레이션 계획 · {} ──",
            leader.label().name()
        )
        .map_err(err)?;
        let prompt = self.planner_prompt()?;
        let code = process::execute(
            &planner,
            LaunchMode::Plan,
            prompt.as_bytes(),
            self.log,
            Some(&mut plan_output),
            self.scratch,
        )?;
        if code != Some(0) {
            return Ok(code);
        }

        let tasks = read_plan(&mut plan_output)?.tasks;
        let waves = execution_waves(&tasks, self.agents.len())?;
        let mut responses = HashMap::new();

        for batch in waves
            .iter()
            .flat_map(|wave| wave.chunks(MAX_CONCURRENT_TASKS))
        {
            let assignments: Vec<_> = batch.iter().map(|&index| &tasks[index]).collect();
            let code = self.run_batch(&assignments, &mut responses)?;
            if code != Some(0) {
                return Ok(code);
            }
        }
        Ok(Some(0))
    }

    fn planner_prompt(&self) -> Result<String> {
        let roster: Vec<_> = self
            .agents
            .iter()
            .enumerate()
            .map(|(index, agent)| {
                serde_json::json!({
                    "number": index + 1,
                    "name": agent.label().name(),
                    "role": agent.role.unwrap_or(AgentRole::Worker),
                    "cli": agent.cli,
                })
            })
            .collect();
        let roster = serde_json::to_string(&roster).map_err(err)?;
        let workspace = workspace_context(self.workspace)?;
        Ok(format!(
            "{PLANNER_INSTRUCTIONS}\nAgents: {roster}\nWorking directory: {}\n{workspace}\nUser request:\n{}",
            self.workspace.working_directory, self.user_request
        ))
    }

    fn run_batch<'task>(
        &self,
        tasks: &[&'task Task],
        responses: &mut Responses<'task>,
    ) -> Result<Option<i32>> {
        let names = tasks
            .iter()
            .map(|task| task.id.as_str())
            .collect::<Vec<_>>()
            .join(", ");
        writeln!(&*self.log, "\n작업 실행 · {names}").map_err(err)?;
        let runs = thread::scope(|scope| {
            let pending: Vec<_> = tasks
                .iter()
                .map(|task| {
                    let prompt = self.task_prompt(task, responses);
                    scope.spawn(move || self.run_task(task, prompt?))
                })
                .collect();
            pending
                .into_iter()
                .map(|handle| {
                    handle
                        .join()
                        .unwrap_or_else(|_| Err("에이전트 실행이 중단됐습니다.".into()))
                })
                .collect::<Vec<_>>()
        });
        let mut result = Ok(Some(0));
        for (task, run) in tasks.iter().zip(runs) {
            let outcome = self.record_task(task, run, responses);
            if result == Ok(Some(0)) {
                result = outcome;
            }
        }
        result
    }

    fn run_task(&self, task: &Task, prompt: File) -> Result<TaskRun> {
        let target = self.workspace.for_agent(self.agents[task.agent - 1]);
        let log = tempfile::tempfile_in(self.scratch).map_err(err)?;
        let mut response = tempfile::tempfile_in(self.scratch).map_err(err)?;
        let outcome = process::execute(
            &target,
            LaunchMode::Task,
            prompt,
            &log,
            Some(&mut response),
            self.scratch,
        );
        Ok(TaskRun {
            log,
            response,
            outcome,
        })
    }

    fn task_prompt(&self, task: &Task, responses: &mut Responses<'_>) -> Result<File> {
        let agent = self.agents[task.agent - 1].label();
        let mut prompt = tempfile::tempfile_in(self.scratch).map_err(err)?;
        let workspace = workspace_context(self.workspace)?;
        writeln!(prompt, "You are {}. Perform the assigned task below. Use the overall request and dependency results as context.\n{workspace}Overall user request:\n{}", agent.name(), self.user_request).map_err(err)?;
        for dependency in &task.depends_on {
            let response = responses
                .get_mut(dependency.as_str())
                .ok_or("선행 작업 결과를 찾을 수 없습니다.")?;
            writeln!(prompt, "\nResult from task {dependency}:").map_err(err)?;
            response.rewind().map_err(err)?;
            io::copy(response, &mut prompt).map_err(err)?;
        }
        writeln!(prompt, "\nAssigned task:\n{}", task.prompt).map_err(err)?;
        prompt.rewind().map_err(err)?;
        Ok(prompt)
    }

    fn record_task<'task>(
        &self,
        task: &'task Task,
        run: Result<TaskRun>,
        responses: &mut Responses<'task>,
    ) -> Result<Option<i32>> {
        let agent = self.agents[task.agent - 1].label();
        let mut log = self.log;
        writeln!(log, "\n── {} · {} ──", agent.name(), task.id).map_err(err)?;
        let mut run = run.map_err(|error| format!("{} · {} · {error}", agent.name(), task.id))?;
        run.log.rewind().map_err(err)?;
        io::copy(&mut run.log, &mut log).map_err(err)?;
        match &run.outcome {
            Ok(Some(0)) => {
                responses.insert(task.id.as_str(), run.response);
            }
            Ok(code) => {
                writeln!(
                    log,
                    "\n{} · {}",
                    task.id,
                    cli_error(*code).unwrap_or_default()
                )
                .map_err(err)?;
            }
            Err(error) => writeln!(log, "\n{} · {error}", task.id).map_err(err)?,
        }
        run.outcome
    }
}

fn read_plan(file: &mut File) -> Result<Plan> {
    file.rewind().map_err(err)?;
    let mut text = String::new();
    file.take(MAX_PLAN_BYTES + 1)
        .read_to_string(&mut text)
        .map_err(err)?;
    require(
        text.len() as u64 <= MAX_PLAN_BYTES,
        "오케스트레이션 계획이 너무 큽니다.",
    )?;
    let text = text.trim();
    let json = text
        .strip_prefix("```json")
        .or_else(|| text.strip_prefix("```"))
        .and_then(|block| block.trim_end().strip_suffix("```"))
        .unwrap_or(text);
    serde_json::from_str(json).map_err(|_| {
        "오케스트레이터가 작업 계획을 JSON으로 반환하지 않았습니다. 실행 결과를 확인하세요.".into()
    })
}

fn execution_waves(tasks: &[Task], agent_count: usize) -> Result<Vec<Vec<usize>>> {
    require(
        !tasks.is_empty() && tasks.len() <= MAX_TASKS,
        "오케스트레이션 계획에는 작업이 1개 이상 30개 이하로 있어야 합니다.",
    )?;
    let ids: HashSet<_> = tasks.iter().map(|task| task.id.as_str()).collect();
    require(
        ids.len() == tasks.len(),
        "오케스트레이션 계획에 중복된 작업 ID가 있습니다.",
    )?;
    for task in tasks {
        validate_task(task, agent_count, &ids)?;
    }

    let mut pending: Vec<_> = (0..tasks.len()).collect();
    let mut available = HashSet::new();
    let mut waves = Vec::new();
    while !pending.is_empty() {
        let (ready, waiting): (Vec<usize>, _) = pending.into_iter().partition(|&index| {
            tasks[index]
                .depends_on
                .iter()
                .all(|id| available.contains(id.as_str()))
        });
        require(
            !ready.is_empty(),
            "오케스트레이션 계획에 순환 의존성이 있습니다.",
        )?;
        available.extend(ready.iter().map(|&index| tasks[index].id.as_str()));
        waves.push(ready);
        pending = waiting;
    }
    Ok(waves)
}

fn validate_task(task: &Task, agent_count: usize, ids: &HashSet<&str>) -> Result<()> {
    require(
        !task.id.is_empty()
            && task.id.len() <= 64
            && task
                .id
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || b"-_".contains(&byte)),
        "오케스트레이션 계획의 작업 ID가 올바르지 않습니다.",
    )?;
    require(
        (1..=agent_count).contains(&task.agent),
        "오케스트레이션 계획이 선택하지 않은 에이전트를 사용하려고 합니다.",
    )?;
    require(
        !task.prompt.trim().is_empty()
            && !task.prompt.contains('\0')
            && task.prompt.len() <= 1_000_000,
        "오케스트레이션 계획의 요청 내용이 올바르지 않습니다.",
    )?;
    require(
        task.depends_on.iter().all(|id| ids.contains(id.as_str())),
        "오케스트레이션 계획에 알 수 없는 선행 작업이 있습니다.",
    )
}
