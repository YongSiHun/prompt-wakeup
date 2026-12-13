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
    let schedule = Schedule {
        id: uuid::Uuid::new_v4().to_string(),
        input,
        status: ScheduleStatus::Pending,
        cancellation_recorded: false,
    };
    let id = uuid::Uuid::new_v4().to_string();
    ExecutionService::prepare(repository, &schedule, &id).unwrap();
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

    let result = execute(&input, &tempfile::tempfile().unwrap()).unwrap();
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
    target.cli = AgentId::Custom(uuid::Uuid::new_v4());
    let arguments = vec!["--run".to_string(), "two words".to_string()];
    target.cli_options = Some(CustomCliOptions {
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
    let (_directory, _, input) = fixture(13);
    let result = execute(&input, &tempfile::tempfile().unwrap()).unwrap();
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
