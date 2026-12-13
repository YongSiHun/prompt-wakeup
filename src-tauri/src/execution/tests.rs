use super::*;

// 테스트 · fixture
fn fixture(code: i32) -> (tempfile::TempDir, StorageRepository, ScheduleInput) {
    let directory = tempfile::tempdir().unwrap();
    let repository = StorageRepository::at(directory.path().join("data")).unwrap();
    let input = crate::test_support::input(directory.path());
    let script = format!("const fs=require('node:fs');if(process.argv.includes('--version')){{console.log('fixture 1');process.exit(0)}}console.log('한글 stdout');console.error('stderr fixture');const data=[];process.stdin.on('data',c=>data.push(c));process.stdin.on('end',()=>{{fs.writeFileSync('received.txt',Buffer.concat(data));process.exit({code})}});");
    std::fs::write(directory.path().join("fixture.cjs"), script).unwrap();
    std::fs::write(crate::test_support::cli_path(directory.path()), cli_shim()).unwrap();
    (directory, repository, input)
}
// 테스트 · cli shim
fn cli_shim() -> &'static str {
    if cfg!(windows) {
        "@echo off\r\nnode \"%~dp0fixture.cjs\" %*\r\n"
    } else {
        "#!/bin/sh\nexec node \"$(dirname \"$0\")/fixture.cjs\" \"$@\"\n"
    }
}
// 테스트 · prepare
fn prepare(repository: &StorageRepository, input: ScheduleInput) -> String {
    prepare_with_settings(repository, input, &Settings::default())
}

fn prepare_with_settings(
    repository: &StorageRepository,
    input: ScheduleInput,
    settings: &Settings,
) -> String {
    let schedule = Schedule {
        id: uuid::Uuid::new_v4().to_string(),
        input,
        status: ScheduleStatus::Pending,
        cancellation_recorded: false,
    };
    let id = uuid::Uuid::new_v4().to_string();
    ExecutionService::prepare(repository, &schedule, &id, settings).unwrap();
    id
}
#[test]
// 테스트 · 빈 문서 폴더에서 작업 폴더와 프롬프트 전달
fn codex_exec_runs_in_an_empty_folder_and_preserves_prompt() {
    let (directory, _, mut input) = fixture(0);
    let workspace = directory.path().join("문서 작업");
    std::fs::create_dir(&workspace).unwrap();
    let ScheduleTarget::Cli(target) = &mut input.target else {
        unreachable!()
    };
    target.working_directory = workspace.to_str().unwrap().into();

    let result = execute(&input, &tempfile::tempfile().unwrap(), directory.path()).unwrap();
    assert_eq!(result, Some(0));
    assert_eq!(
        std::fs::read_to_string(workspace.join("received.txt")).unwrap(),
        input.prompt.as_ref()
    );
    assert!(!workspace.join("bad").exists());
}
#[test]
fn custom_cli_receives_its_arguments_and_prompt() {
    let (directory, repository, mut input) = fixture(0);
    let ScheduleTarget::Cli(target) = &mut input.target else {
        unreachable!()
    };
    target.agent.cli = AgentId::Custom(uuid::Uuid::new_v4());
    let arguments = vec!["--run".to_string(), "two words".to_string()];
    target.agent.cli_options = Some(CustomCliOptions {
        name: "직접 연결한 CLI".into(),
        arguments: arguments.clone(),
    });
    std::fs::write(
        directory.path().join("fixture.cjs"),
        "require('fs').writeFileSync('arguments.json', JSON.stringify(process.argv.slice(2))); process.stdin.pipe(require('fs').createWriteStream('received.txt'));",
    ).unwrap();

    let id = prepare(&repository, input.clone());
    run_job_at(&repository, &id).unwrap();
    let result = ExecutionService::result(&repository, &id).unwrap().unwrap();
    assert_eq!(result.exit_code, Some(0));
    let actual: Vec<String> =
        serde_json::from_slice(&std::fs::read(directory.path().join("arguments.json")).unwrap())
            .unwrap();
    assert_eq!(actual, arguments);
    assert_eq!(
        std::fs::read_to_string(directory.path().join("received.txt")).unwrap(),
        input.prompt.as_ref()
    );
}

#[test]
fn registered_files_reach_custom_cli_through_the_signed_job() {
    let (directory, repository, mut input) = fixture(0);
    let root = directory.path();
    let ScheduleTarget::Cli(target) = &mut input.target else {
        unreachable!()
    };
    let kind = AgentId::Custom(uuid::Uuid::new_v4());
    target.agent.cli = kind;
    target.agent.cli_options = Some(CustomCliOptions {
        name: "팀 CLI".into(),
        arguments: vec!["--mcp-config".into(), "{mcp_config}".into()],
    });
    let mut settings = Settings::default();
    settings.agent_integrations.insert(
        kind,
        AgentIntegrations {
            skill_files: vec![
                integration_file(root, "review.md", "# Review skill"),
                integration_file(root, "style.md", "# Style skill"),
            ],
            mcp_files: vec![
                integration_file(
                    root,
                    "one.json",
                    r#"{"mcpServers":{"one":{"command":"example"}}}"#,
                ),
                integration_file(
                    root,
                    "two.json",
                    r#"{"mcpServers":{"two":{"url":"https://example.com/mcp"}}}"#,
                ),
            ],
        },
    );
    settings.agent_integrations.insert(
        CliKind::Codex.into(),
        AgentIntegrations {
            skill_files: vec![root.join("absent.md").to_string_lossy().into_owned()],
            mcp_files: Vec::new(),
        },
    );
    std::fs::write(
        root.join("fixture.cjs"),
        r#"
const fs = require('node:fs');
const path = process.argv[3];
if (process.argv[2] !== '--mcp-config' || path !== process.env.PROMPT_WAKEUP_MCP_CONFIG) {
  process.exit(8);
}
fs.writeFileSync('mcp-read.json', fs.readFileSync(path));
fs.writeFileSync('mcp-path.txt', path);
process.stdin.pipe(fs.createWriteStream('received.txt'));
"#,
    )
    .unwrap();

    let original_prompt = input.prompt.clone();
    let id = prepare_with_settings(&repository, input, &settings);
    std::fs::write(root.join("style.md"), "# Updated style skill").unwrap();
    run_job_at(&repository, &id).unwrap();
    let result = ExecutionService::result(&repository, &id).unwrap().unwrap();
    assert_eq!(result.exit_code, Some(0), "{:?}", result.error);
    assert_custom_cli_integrations(root, &original_prompt);
}

fn assert_custom_cli_integrations(root: &Path, prompt: &str) {
    let request = std::fs::read_to_string(root.join("received.txt")).unwrap();
    assert!(
        ["# Review skill", "# Updated style skill"]
            .into_iter()
            .all(|skill| request.contains(skill)),
        "{request}"
    );
    assert!(request.ends_with(prompt));
    let config = read_request(root, "mcp-read");
    assert_eq!(config["mcpServers"].as_object().unwrap().len(), 2);
    let path = std::fs::read_to_string(root.join("mcp-path.txt")).unwrap();
    assert!(!Path::new(&path).exists());
}

fn integration_file(root: &Path, name: &str, content: &str) -> String {
    let path = root.join(name);
    std::fs::write(&path, content).unwrap();
    path.to_str().unwrap().to_owned()
}

#[test]
// 테스트 · nonzero exit is recorded without retry
fn nonzero_exit_is_recorded_without_retry() {
    let (directory, repository, input) = fixture(7);
    let id = prepare(&repository, input);
    run_job_at(&repository, &id).unwrap();
    let result = ExecutionService::result(&repository, &id).unwrap().unwrap();
    assert_eq!(result.exit_code, Some(7));
    assert!(result.error.is_some());
    assert!(run_job_at(&repository, &id).is_err());
    assert!(directory.path().join("received.txt").exists());
}
#[test]
// 테스트 · denied cli exit is not completed
fn denied_cli_exit_is_not_completed() {
    let (directory, _, input) = fixture(13);
    let result = execute(&input, &tempfile::tempfile().unwrap(), directory.path()).unwrap();
    assert_eq!(result, Some(13));
}
#[test]
// 테스트 · tampered ticket never runs
fn tampered_ticket_never_runs() {
    let (directory, repository, input) = fixture(0);
    for field in ["signature", "payload"] {
        let id = prepare(&repository, input.clone());
        let path = repository.run_path(&id, "ticket").unwrap();
        let mut data: serde_json::Value =
            serde_json::from_slice(&std::fs::read(&path).unwrap()).unwrap();
        data[field] = "00".into();
        atomic(&path, &data).unwrap();
        assert!(run_job_at(&repository, &id).is_err());
        assert!(!directory.path().join("received.txt").exists());
    }
}

#[test]
// 테스트 · output survives completion and repository reopen
fn output_survives_completion_and_repository_reopen() {
    let (_directory, repository, input) = fixture(0);
    let id = prepare(&repository, input);
    run_job_at(&repository, &id).unwrap();
    let reopened = StorageRepository::at(repository.root.clone()).unwrap();
    let text = std::fs::read_to_string(reopened.run_path(&id, "output").unwrap()).unwrap();
    assert!(text.contains("한글 stdout"));
    assert!(text.contains("stderr fixture"));
    assert!(text.contains("정상 종료"));
    reopened.remove_run(&id);
    assert!(!reopened.run_path(&id, "output").unwrap().exists());
}

#[test]
// 테스트 · 이미 존재하는 출력 파일 보존과 실행 실패 기록
fn output_collision_preserves_the_file_and_records_failure() {
    let (directory, repository, input) = fixture(0);
    let id = prepare(&repository, input);
    let output = repository.run_path(&id, "output").unwrap();
    std::fs::write(&output, "기존 출력").unwrap();

    run_job_at(&repository, &id).unwrap();
    let result = ExecutionService::result(&repository, &id).unwrap().unwrap();
    assert!(result
        .error
        .unwrap()
        .contains("결과 파일을 만들 수 없습니다"));
    assert_eq!(std::fs::read_to_string(output).unwrap(), "기존 출력");
    assert!(!directory.path().join("received.txt").exists());
}

#[test]
// 테스트 · large stdout and stderr are not truncated
fn large_stdout_and_stderr_are_not_truncated() {
    let (directory, repository, input) = fixture(7);
    std::fs::write(directory.path().join("fixture.cjs"),
        "process.stdin.resume();process.stdin.on('end',()=>{require('fs').writeSync(1,'x'.repeat(200000));require('fs').writeSync(2,'y'.repeat(200000));process.exit(7)});").unwrap();
    let id = prepare(&repository, input);
    run_job_at(&repository, &id).unwrap();
    let text = std::fs::read_to_string(repository.run_path(&id, "output").unwrap()).unwrap();
    assert_eq!(text.matches('x').count(), 200000);
    assert_eq!(text.matches('y').count(), 200000);
    assert_eq!(
        ExecutionService::result(&repository, &id)
            .unwrap()
            .unwrap()
            .exit_code,
        Some(7)
    );
}

fn orchestration_cli(directory: &Path, stem: &str, cli: AgentId, role: AgentRole) -> ScheduleAgent {
    let path = directory.join(if cfg!(windows) {
        format!("{stem}.cmd")
    } else {
        stem.to_owned()
    });
    let shim = if cfg!(windows) {
        format!("@echo off\r\nnode \"%~dp0orchestration.cjs\" {stem} %*\r\n")
    } else {
        format!("#!/bin/sh\nexec node \"$(dirname \"$0\")/orchestration.cjs\" {stem} \"$@\"\n")
    };
    std::fs::write(&path, shim).unwrap();
    crate::test_support::make_executable(&path);
    let cli_options = matches!(cli, AgentId::Custom(_)).then(|| CustomCliOptions {
        name: "Custom worker".into(),
        arguments: Vec::new(),
    });
    ScheduleAgent {
        cli,
        cli_path: path.to_string_lossy().into_owned(),
        role: Some(role),
        nickname: format!("{stem}-role"),
        cli_options,
        integrations: AgentIntegrations::default(),
    }
}

fn orchestration_fixture(plan: &str) -> (tempfile::TempDir, StorageRepository, ScheduleInput) {
    let (directory, repository, mut input) = fixture(0);
    let root = directory.path();
    std::fs::write(root.join("plan.json"), plan).unwrap();
    std::fs::write(root.join("orchestration.cjs"), r#"
const fs = require('node:fs');
const [name, ...args] = process.argv.slice(2);
const planning = args.includes('default');
const chunks = [];
process.stdin.on('data', chunk => chunks.push(chunk));
process.stdin.on('end', () => {
  const request = Buffer.concat(chunks).toString();
  const configIndex = args.indexOf('--mcp-config');
  const mcp = configIndex === -1 ? null : JSON.parse(fs.readFileSync(args[configIndex + 1], 'utf8'));
  fs.writeFileSync(name + (planning ? '-planner' : '-worker') + '.json', JSON.stringify({ args, request, mcp }));
  if (planning) {
    console.log(fs.readFileSync('plan.json', 'utf8'));
  } else if (request.includes('FAIL THIS ASSIGNMENT')) {
    process.exitCode = 7;
  } else {
    console.log(name + ' produced a result');
    console.error(name + ' diagnostic');
  }
});
"#).unwrap();

    let ScheduleTarget::Cli(target) = &mut input.target else {
        unreachable!()
    };
    let extra = root.join("공유 폴더");
    let docs = root.join("검토 자료");
    std::fs::create_dir(&extra).unwrap();
    std::fs::create_dir(&docs).unwrap();
    target.agent = orchestration_cli(root, "codex", CliKind::Codex.into(), AgentRole::Worker);
    target.additional_directories = [&extra, &docs]
        .map(|path| path.to_string_lossy().into_owned())
        .to_vec();
    target.approve_edits = true;
    target.trust_gemini_workspace = true;
    input.participants = vec![
        orchestration_cli(
            root,
            "gemini",
            CliKind::Gemini.into(),
            AgentRole::Orchestrator,
        ),
        orchestration_cli(root, "claude", CliKind::Claude.into(), AgentRole::Worker),
        orchestration_cli(
            root,
            "custom",
            AgentId::Custom(uuid::Uuid::new_v4()),
            AgentRole::Worker,
        ),
    ];
    input.prompt = "codex-role과 claude-role의 결과를 custom-role이 정리해 주세요.".into();
    (directory, repository, input)
}

fn read_request(directory: &Path, name: &str) -> serde_json::Value {
    serde_json::from_slice(&std::fs::read(directory.join(format!("{name}.json"))).unwrap()).unwrap()
}

#[test]
fn chosen_orchestrator_assigns_workers_and_routes_only_declared_dependencies() {
    let plan = r#"{"tasks":[
        {"id":"combine","agent":4,"prompt":"Combine the results","depends_on":["write","review"]},
        {"id":"write","agent":1,"prompt":"Write the files"},
        {"id":"review","agent":3,"prompt":"Review the existing files"},
        {"id":"verify","agent":2,"prompt":"Check the combined result","depends_on":["combine"]}
    ]}"#;
    let (directory, repository, input) = orchestration_fixture(plan);
    let id = prepare(&repository, input.clone());
    run_job_at(&repository, &id).unwrap();
    let result = ExecutionService::result(&repository, &id).unwrap().unwrap();
    assert_eq!(result.exit_code, Some(0), "{:?}", result.error);

    let root = directory.path();
    assert_planner_request(root, &input.prompt);

    let folders = &input.target.cli().unwrap().additional_directories;
    let gemini = read_request(root, "gemini-worker");
    assert_worker_arguments(&read_request(root, "codex-worker"), folders, &["--add-dir"]);
    assert_worker_arguments(
        &read_request(root, "claude-worker"),
        folders,
        &["--add-dir", "acceptEdits"],
    );
    assert_worker_arguments(&gemini, folders, &["--include-directories", "auto_edit"]);
    assert_dependency_requests(root, &gemini);
    let output = std::fs::read_to_string(repository.run_path(&id, "output").unwrap()).unwrap();
    assert!(output.contains("claude diagnostic"));
    assert!(output.contains("custom-role · combine"));
}

#[test]
fn orchestration_routes_integrations_to_the_configured_agent() {
    let plan = r#"{"tasks":[{"id":"write","agent":1,"prompt":"Write"},{"id":"review","agent":3,"prompt":"Review"}]}"#;
    let (directory, repository, input) = orchestration_fixture(plan);
    let root = directory.path();
    let mut settings = Settings::default();
    settings.agent_integrations.insert(
        CliKind::Claude.into(),
        AgentIntegrations {
            skill_files: vec![integration_file(root, "claude.md", "# Claude skill")],
            mcp_files: vec![integration_file(
                root,
                "claude.json",
                r#"{"mcpServers":{"review":{"command":"example"}}}"#,
            )],
        },
    );
    settings.agent_integrations.insert(
        CliKind::Gemini.into(),
        AgentIntegrations {
            skill_files: vec![integration_file(root, "planner.md", "# Planner skill")],
            mcp_files: vec![root.join("unused.json").to_string_lossy().into_owned()],
        },
    );

    let id = prepare_with_settings(&repository, input, &settings);
    run_job_at(&repository, &id).unwrap();
    let result = ExecutionService::result(&repository, &id).unwrap().unwrap();
    assert_eq!(result.exit_code, Some(0), "{:?}", result.error);
    assert_agent_integrations(root);
}

fn assert_agent_integrations(root: &Path) {
    let claude = read_request(root, "claude-worker");
    let codex = read_request(root, "codex-worker");
    let planner = read_request(root, "gemini-planner");
    assert!(claude["request"]
        .as_str()
        .unwrap()
        .contains("# Claude skill"));
    assert_eq!(claude["mcp"]["mcpServers"]["review"]["command"], "example");
    assert!(!codex["request"]
        .as_str()
        .unwrap()
        .contains("# Claude skill"));
    assert!(planner["request"]
        .as_str()
        .unwrap()
        .contains("# Planner skill"));
}

fn assert_planner_request(root: &Path, original: &str) {
    let planner = read_request(root, "gemini-planner");
    let request = planner["request"].as_str().unwrap();
    assert!(request.contains(original));
    assert!(request.contains("gemini-role"));
    assert!(!root.join("codex-planner.json").exists());
}

fn assert_dependency_requests(root: &Path, gemini: &serde_json::Value) {
    let custom = read_request(root, "custom-worker");
    let combined = custom["request"].as_str().unwrap();
    assert!(
        combined.contains("codex produced a result")
            && combined.contains("claude produced a result"),
        "{combined}"
    );
    assert!(!combined.contains("diagnostic"), "{combined}");
    let verification = gemini["request"].as_str().unwrap();
    assert!(
        verification.contains("custom produced a result"),
        "{verification}"
    );
    assert!(
        !verification.contains("codex produced a result"),
        "{verification}"
    );
}

fn assert_worker_arguments(entry: &serde_json::Value, folders: &[String], flags: &[&str]) {
    let args = entry["args"].as_array().unwrap();
    assert!(flags
        .iter()
        .all(|flag| args.contains(&serde_json::json!(flag))));
    assert!(folders
        .iter()
        .all(|folder| args.contains(&serde_json::json!(folder))));
}

#[test]
fn failed_worker_blocks_dependent_task() {
    let plan = r#"{"tasks":[
       {"id":"fail","agent":1,"prompt":"FAIL THIS ASSIGNMENT"},
       {"id":"blocked","agent":3,"prompt":"This must not run","depends_on":["fail"]}
    ]}"#;
    let (directory, repository, input) = orchestration_fixture(plan);
    let id = prepare(&repository, input);
    run_job_at(&repository, &id).unwrap();
    let result = ExecutionService::result(&repository, &id).unwrap().unwrap();
    assert_eq!(result.exit_code, Some(7));
    assert!(!directory.path().join("claude-worker.json").exists());
}

#[test]
fn invalid_plan_does_not_dispatch_workers() {
    let plan = r#"{"tasks":[
       {"id":"first","agent":1,"prompt":"First job","depends_on":["second"]},
       {"id":"second","agent":3,"prompt":"Second job","depends_on":["first"]}
    ]}"#;
    let (directory, repository, input) = orchestration_fixture(plan);
    let id = prepare(&repository, input);
    run_job_at(&repository, &id).unwrap();
    let result = ExecutionService::result(&repository, &id).unwrap().unwrap();
    assert!(result.error.unwrap().contains("순환 의존성"));
    assert!(!directory.path().join("codex-worker.json").exists());
    assert!(!directory.path().join("claude-worker.json").exists());
}
