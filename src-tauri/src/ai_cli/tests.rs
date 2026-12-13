use super::*;
use crate::test_support::{cli_path, input};

#[test]
// 테스트 · adapters keep prompts out of arguments
fn adapters_keep_prompts_out_of_arguments() {
    let directory = tempfile::tempdir().unwrap();
    let input = input(directory.path());
    let target = input.target.cli().unwrap();
    let plans = CliKind::ALL.map(|kind| {
        let agent = ScheduleAgent {
            cli: kind.into(),
            ..target.agent.clone()
        };
        plan(&target.for_agent(&agent), LaunchMode::Task)
    });
    assert_adapter_arguments(&plans);
    for plan in plans {
        assert_prompt_delivery(&plan, &input.prompt);
    }
}

#[test]
// 테스트 · version detects stub cli
fn version_detects_stub_cli() {
    let directory = tempfile::tempdir().unwrap();
    input(directory.path());
    assert!(
        crate::ai_cli::version(cli_path(directory.path()).to_str().unwrap())
            .unwrap()
            .contains("fake-cli")
    );
}

#[test]
// 테스트 · verbose version output does not fill the pipe
fn verbose_version_output_does_not_fill_the_pipe() {
    let directory = tempfile::tempdir().unwrap();
    input(directory.path());
    let path = cli_path(directory.path());
    let script = if cfg!(windows) {
        "@echo off\r\nfor /L %%i in (1,1,1200) do @echo fake-cli version output with a long line to exceed the pipe capacity for this test\r\nexit /b 0\r\n"
    } else {
        "#!/bin/sh\ni=0\nwhile [ $i -lt 20000 ]; do echo fake-cli version output; i=$((i+1)); done\n"
    };
    std::fs::write(&path, script).unwrap();
    let version = crate::ai_cli::version(path.to_str().unwrap()).unwrap();
    assert!(version.starts_with("fake-cli"));
    assert!(version.len() <= 4096);
}

// 테스트 · assert adapter arguments
fn assert_adapter_arguments(plans: &[LaunchPlan; 3]) {
    assert_eq!(
        plans[0].arguments,
        [
            "exec",
            "--skip-git-repo-check",
            "--sandbox",
            "workspace-write",
            "-"
        ]
    );
    assert_eq!(plans[1].arguments, vec!["-p"]);
    assert_eq!(
        plans[2].arguments,
        vec!["-p", "Execute the task supplied on stdin"]
    );
}

// 테스트 · assert prompt delivery
fn assert_prompt_delivery(plan: &LaunchPlan, prompt: &str) {
    assert!(!plan.arguments.iter().any(|argument| argument == prompt));
}
