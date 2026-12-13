export function SetupProgress({
  step,
  busy,
}: {
  step: 0 | 1 | 2;
  busy: boolean;
}) {
  return (
    <ol
      className="setup-progress"
      aria-label="설정 진행 단계"
      aria-live="polite"
    >
      {["설치·연결", "로그인", "준비 확인"].map((label, index) => (
        <li
          key={label}
          aria-current={index === step ? "step" : undefined}
          aria-busy={index === step && busy ? true : undefined}
        >
          {index < step && <span aria-hidden="true">✓ </span>}
          {label}
        </li>
      ))}
    </ol>
  );
}
