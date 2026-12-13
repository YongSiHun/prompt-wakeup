export function PathList({
  label,
  paths,
  onRemove,
}: {
  label: string;
  paths: string[];
  onRemove: (path: string) => void;
}) {
  if (paths.length === 0) return null;
  return (
    <ul className="path-list" aria-label={label}>
      {paths.map((path) => (
        <li key={path}>
          <code>{path}</code>
          <button
            type="button"
            aria-label={path + " 제거"}
            onClick={() => onRemove(path)}
          >
            제거
          </button>
        </li>
      ))}
    </ul>
  );
}
