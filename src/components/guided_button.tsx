import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
} from "react";

type BubblePosition = CSSProperties & { "--help-anchor": string };

type GuidedButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  help: string;
  helpLabel?: string;
};

export function GuidedButton({ help, helpLabel, ...props }: GuidedButtonProps) {
  const label = helpLabel ?? props["aria-label"] ?? buttonText(props.children);
  return (
    <span className="guided-button">
      <button type="button" title={help} {...props} />
      <HelpTip label={label} text={help} />
    </span>
  );
}

function buttonText(children: GuidedButtonProps["children"]) {
  return typeof children === "string" ? children : "이 버튼";
}

export function HelpTip({ label, text }: { label: string; text: string }) {
  const id = useId();
  const anchor = useRef<HTMLButtonElement>(null);
  const [position, setPosition] = useState<BubblePosition | null>(null);

  useEffect(() => {
    if (!position) return;
    const close = () => setPosition(null);
    const outside = (event: PointerEvent) => {
      if (event.target !== anchor.current) close();
    };
    window.addEventListener("pointerdown", outside);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [position]);

  return (
    <>
      <button
        ref={anchor}
        type="button"
        className="help-trigger"
        aria-label={label + " 도움말"}
        title={label + " 도움말"}
        aria-expanded={Boolean(position)}
        aria-controls={id}
        aria-describedby={position ? id : undefined}
        onClick={(event) =>
          setPosition(position ? null : place(event.currentTarget))
        }
        onBlur={() => setPosition(null)}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !position) return;
          event.preventDefault();
          event.stopPropagation();
          setPosition(null);
        }}
      >
        ?
      </button>
      <span
        id={id}
        className="help-bubble"
        data-above={position?.bottom !== undefined || undefined}
        role="tooltip"
        hidden={!position}
        style={position ?? undefined}
      >
        {text}
      </span>
    </>
  );
}

function place(anchor: HTMLButtonElement): BubblePosition {
  const rect = anchor.getBoundingClientRect();
  const left = Math.max(12, Math.min(rect.left - 110, window.innerWidth - 272));
  const common = {
    left,
    "--help-anchor": Math.max(10, rect.left + rect.width / 2 - left) + "px",
  };
  return rect.bottom + 145 > window.innerHeight
    ? { ...common, bottom: window.innerHeight - rect.top + 7 }
    : { ...common, top: rect.bottom + 7 };
}
