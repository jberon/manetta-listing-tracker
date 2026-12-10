import type { ReactNode } from 'react';

/* ── Parcel Grid design system ─────────────────────────────
   Concept: a surveyor's parcel map — fine grid lines, lot
   boundaries, mono data callouts. Light "paper" slides for
   facts; deep ink slides for narrative turns. Amber marks
   the future; blue marks what exists today.               */

export const ink = '#0B1D33';
export const paper = '#F7F8FA';
export const blue = '#1D4ED8';
export const amber = '#D97706';

export function GridBg({ dark = false }: { dark?: boolean }) {
  const line = dark ? 'rgba(255,255,255,0.045)' : 'rgba(11,29,51,0.05)';
  return (
    <div
      aria-hidden
      className="absolute inset-0 pointer-events-none"
      style={{
        backgroundImage: `linear-gradient(${line} 1px, transparent 1px), linear-gradient(90deg, ${line} 1px, transparent 1px)`,
        backgroundSize: '64px 64px',
      }}
    />
  );
}

export function Frame({
  children,
  dark = false,
  pageNo,
  kicker,
}: {
  children: ReactNode;
  dark?: boolean;
  pageNo: string;
  kicker: string;
}) {
  return (
    <div
      className="slide relative flex flex-col"
      style={{
        background: dark ? ink : paper,
        color: dark ? paper : ink,
        fontFamily: 'var(--font-body-family)',
      }}
    >
      <GridBg dark={dark} />
      <div className="relative flex items-center justify-between px-[5.5vw] pt-[4.2vh]">
        <div className="flex items-center gap-[0.9vw]">
          <div
            className="w-[1.05vw] h-[1.05vw] rounded-[0.2vw]"
            style={{ background: blue }}
          />
          <span
            className="uppercase font-mono"
            style={{
              fontSize: '0.95vw',
              letterSpacing: '0.22em',
              color: dark ? 'rgba(247,248,250,0.55)' : 'rgba(11,29,51,0.5)',
            }}
          >
            {kicker}
          </span>
        </div>
        <span
          className="font-mono"
          style={{
            fontSize: '0.95vw',
            color: dark ? 'rgba(247,248,250,0.4)' : 'rgba(11,29,51,0.35)',
          }}
        >
          MANETTA LISTING TRACKER · {pageNo}
        </span>
      </div>
      <div className="relative flex-1 px-[5.5vw] pb-[5vh] flex flex-col min-h-0">
        {children}
      </div>
    </div>
  );
}

export function H1({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return (
    <h1
      className="font-extrabold"
      style={{
        fontFamily: 'var(--font-display-family)',
        fontSize: '4.4vw',
        lineHeight: 1.04,
        letterSpacing: '-0.025em',
        color: dark ? paper : ink,
      }}
    >
      {children}
    </h1>
  );
}

export function Tag({ kind }: { kind: 'now' | 'next' | 'later' }) {
  const map = {
    now: { label: 'LIVE TODAY', bg: 'rgba(29,78,216,0.12)', fg: blue, bd: 'rgba(29,78,216,0.35)' },
    next: { label: 'PLANNED', bg: 'rgba(217,119,6,0.10)', fg: amber, bd: 'rgba(217,119,6,0.35)' },
    later: { label: 'VISION', bg: 'rgba(91,107,127,0.10)', fg: '#5B6B7F', bd: 'rgba(91,107,127,0.35)' },
  } as const;
  const t = map[kind];
  return (
    <span
      className="inline-flex items-center font-mono font-semibold uppercase rounded-full"
      style={{
        fontSize: '0.75vw',
        letterSpacing: '0.14em',
        padding: '0.35vw 0.9vw',
        background: t.bg,
        color: t.fg,
        border: `1px solid ${t.bd}`,
      }}
    >
      {t.label}
    </span>
  );
}

export function Shot({ src, alt, caption }: { src: string; alt: string; caption?: string }) {
  return (
    <figure className="flex flex-col" style={{ minHeight: 0 }}>
      <div
        className="rounded-[0.7vw] overflow-hidden"
        style={{
          border: '1px solid rgba(11,29,51,0.12)',
          boxShadow: '0 1.4vw 3.5vw rgba(11,29,51,0.16)',
          background: '#fff',
        }}
      >
        <div
          className="flex items-center gap-[0.4vw] px-[0.9vw]"
          style={{ height: '2.2vh', background: '#EDF0F4', borderBottom: '1px solid rgba(11,29,51,0.08)' }}
        >
          {['#E25A55', '#E2A93B', '#57B559'].map((c) => (
            <span key={c} className="rounded-full" style={{ width: '0.5vw', height: '0.5vw', background: c }} />
          ))}
        </div>
        <img src={src} alt={alt} className="block w-full" />
      </div>
      {caption ? (
        <figcaption
          className="font-mono mt-[1.2vh]"
          style={{ fontSize: '0.85vw', color: 'rgba(11,29,51,0.5)' }}
        >
          {caption}
        </figcaption>
      ) : null}
    </figure>
  );
}
