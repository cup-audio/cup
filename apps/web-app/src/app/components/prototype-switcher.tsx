// PROTOTYPE (throwaway, branch prototype/cup-55-account-dialog): switches UI variants with ?variant=.
import { css } from "@linaria/core";
import { useRouter, useRouterState } from "@tanstack/react-router";
import React from "react";

export type PrototypeVariant = { key: string; name: string };

export function usePrototypeVariant(variants: readonly PrototypeVariant[]): PrototypeVariant {
  const search = useRouterState({ select: (state) => state.location.search });
  const key: unknown = (search as Record<string, unknown>)["variant"];
  return variants.find((variant) => variant.key === key) ?? variants[0]!;
}

export function PrototypeSwitcher({
  variants,
  current,
}: {
  variants: readonly PrototypeVariant[];
  current: PrototypeVariant;
}): React.ReactNode {
  const router = useRouter();
  const index = variants.indexOf(current);

  const go = React.useCallback(
    (step: number) => {
      const next = variants[(index + step + variants.length) % variants.length]!;
      const { pathname, state } = router.history.location;
      router.history.replace(`${pathname}?variant=${next.key}`, state);
    },
    [index, router, variants],
  );

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.matches("input, textarea") || target.isContentEditable)
      ) {
        return;
      }
      if (event.key === "ArrowLeft") {
        go(-1);
      } else if (event.key === "ArrowRight") {
        go(1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [go]);

  if (!import.meta.env.DEV) {
    return null;
  }

  return (
    <div
      data-prototype-switcher=""
      className={css`
        position: fixed;
        bottom: 16px;
        left: 50%;
        z-index: 10000;

        display: flex;
        gap: 8px;
        align-items: center;
        padding: 6px;

        font:
          600 13px/1 ui-monospace,
          monospace;
        color: #fff;
        background: #ff3d7f;
        border-radius: 9999px;
        box-shadow: 0 4px 16px rgb(0 0 0 / 30%);
        transform: translateX(-50%);

        & button {
          width: 32px;
          height: 32px;
          font: inherit;
          color: inherit;
          cursor: pointer;
          background: rgb(255 255 255 / 20%);
          border: 0;
          border-radius: 9999px;
        }
      `}
    >
      <button type="button" aria-label="Previous variant" onClick={() => go(-1)}>
        ←
      </button>
      <span>
        {current.key} ({current.name})
      </span>
      <button type="button" aria-label="Next variant" onClick={() => go(1)}>
        →
      </button>
    </div>
  );
}
