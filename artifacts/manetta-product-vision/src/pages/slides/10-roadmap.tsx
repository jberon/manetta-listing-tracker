import { Frame, H1, Tag, blue, amber } from '@/components/deck';

const phases = [
  {
    tag: 'next' as const,
    title: 'Phase 1 — Trustworthy core',
    time: 'Near term',
    items: [
      'Data provenance & honest "unknown" states',
      'Stronger sold-comp coverage',
      'User accounts & team ownership',
      'Saved underwriting assumptions & comparisons',
      'Dependable alerts + product analytics',
    ],
  },
  {
    tag: 'next' as const,
    title: 'Phase 2 — Investor workflow',
    time: 'Medium term',
    items: [
      'Investment-thesis profiles beyond teardowns',
      'Scenario-based underwriting (build / flip / hold)',
      'Deal pipeline & team collaboration',
      'Evidence-backed diligence checklists',
      'Explainable personalization from feedback',
    ],
  },
  {
    tag: 'later' as const,
    title: 'Phase 3 — Feasibility platform',
    time: 'Long term',
    items: [
      'Zoning, GIS & parcel feasibility',
      'Flood, wetlands & permit context',
      'Off-market and distress sources',
      'Town-by-town geographic expansion',
      'Citation-backed AI diligence & partner ecosystem',
    ],
  },
];

export default function Slide10() {
  return (
    <Frame pageNo="12" kicker="Roadmap">
      <div className="mt-[3vh] flex items-end justify-between">
        <H1>Earn depth first, then breadth.</H1>
        <p className="max-w-[26vw]" style={{ fontSize: '1vw', lineHeight: 1.5, color: '#5B6B7F' }}>
          Each phase depends on the one before it. Nothing below is promised on
          a date — it&rsquo;s sequenced by dependency.
        </p>
      </div>
      <div className="flex-1 mt-[3.5vh] mb-[2.5vh] grid grid-cols-3 gap-[2vw] items-stretch">
        {phases.map((p, i) => (
          <div
            key={p.title}
            className="rounded-[0.7vw] p-[1.8vw] flex flex-col"
            style={{
              background: '#fff',
              border: `1px solid ${i === 2 ? 'rgba(91,107,127,0.25)' : 'rgba(217,119,6,0.3)'}`,
              boxShadow: '0 0.8vw 2vw rgba(11,29,51,0.06)',
            }}
          >
            <div className="flex items-center justify-between">
              <Tag kind={p.tag} />
              <span className="font-mono" style={{ fontSize: '0.85vw', color: '#5B6B7F' }}>{p.time}</span>
            </div>
            <h3 className="font-bold mt-[1.8vh]" style={{ fontSize: '1.3vw' }}>
              {p.title}
            </h3>
            <ul className="mt-[2vh] flex-1 flex flex-col justify-around gap-[1vh]">
              {p.items.map((it) => (
                <li key={it} className="flex gap-[0.6vw]" style={{ fontSize: '0.98vw', lineHeight: 1.4, color: '#3D4E63' }}>
                  <span style={{ color: i === 2 ? '#5B6B7F' : amber }}>—</span>
                  {it}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="font-mono" style={{ fontSize: '0.9vw', color: blue }}>
        Everything on slides 04–08 is already live. This page is the road ahead.
      </p>
    </Frame>
  );
}
