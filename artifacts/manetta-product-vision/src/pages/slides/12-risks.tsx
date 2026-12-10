import { Frame, H1, amber } from '@/components/deck';

const risks = [
  {
    t: 'Listing-data dependency',
    r: 'Current ingestion uses unofficial endpoints that can change without notice.',
    m: 'Move to licensed MLS / data-vendor feeds as the first monetizable milestone; keep the ingestion layer swappable.',
  },
  {
    t: 'Valuation confidence',
    r: 'Profit estimates can look more certain than the underlying data supports.',
    m: 'Show provenance and ranges, label unknowns honestly, keep every assumption user-editable.',
  },
  {
    t: 'Single-niche concentration',
    r: 'Teardowns in premium NJ towns are a narrow initial market.',
    m: 'That\u2019s deliberate — the wedge proves the workflow; thesis profiles and new geographies expand it in phases.',
  },
  {
    t: 'Platform copycat risk',
    r: 'Portals or data platforms could add teardown filters.',
    m: 'Defensibility comes from workflow depth and the feedback loop — labeled decisions from real investors — not from any single filter.',
  },
];

export default function Slide12() {
  return (
    <Frame pageNo="14" kicker="Risks, honestly">
      <div className="mt-[3vh]">
        <H1>The risks we&rsquo;re managing — openly.</H1>
      </div>
      <div className="flex-1 mt-[3.5vh] grid grid-cols-2 gap-x-[2.5vw] gap-y-[2.5vh] content-start">
        {risks.map((k) => (
          <div
            key={k.t}
            className="rounded-[0.7vw] p-[1.5vw]"
            style={{ background: '#fff', border: '1px solid rgba(11,29,51,0.1)', boxShadow: '0 0.6vw 1.6vw rgba(11,29,51,0.05)' }}
          >
            <h3 className="font-bold" style={{ fontSize: '1.25vw' }}>
              {k.t}
            </h3>
            <p className="mt-[0.8vh]" style={{ fontSize: '0.98vw', lineHeight: 1.45, color: '#5B6B7F' }}>
              {k.r}
            </p>
            <p className="mt-[1vh] pl-[0.9vw]" style={{ fontSize: '0.98vw', lineHeight: 1.45, color: '#0B1D33', borderLeft: `0.18vw solid ${amber}` }}>
              <span className="font-mono uppercase" style={{ fontSize: '0.75vw', letterSpacing: '0.14em', color: amber }}>
                Mitigation ·{' '}
              </span>
              {k.m}
            </p>
          </div>
        ))}
      </div>
    </Frame>
  );
}
