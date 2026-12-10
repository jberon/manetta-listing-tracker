import { Frame, H1, Tag } from '@/components/deck';

const now = [
  'Daily automated sweep of 14 NJ towns',
  'Teardown scoring with plain-English reasons',
  'Grid / table / map discovery with filters & sort',
  'Editable teardown pro-forma per property',
  'Sold comps, town insights & sales-history charts',
  'Shared partner notes, saves, alerts, CSV export',
  'AI assistant for property & market questions',
  'Deployed and used in production',
];

const not = [
  'No user accounts or access control yet',
  'Relies on unofficial listing-data endpoints',
  'Town list is fixed in code, not self-serve',
  'Sold-comp coverage is partial in some towns',
  'Valuation labels are estimates, not appraisals',
  'No revenue; no users beyond the two founding investors',
];

export default function Slide11() {
  return (
    <Frame pageNo="13" kicker="Straight talk">
      <div className="mt-[3vh]">
        <H1>What&rsquo;s real today — and what isn&rsquo;t.</H1>
      </div>
      <div className="flex-1 mt-[3.5vh] grid grid-cols-2 gap-[2.5vw] items-stretch">
        <div
          className="rounded-[0.7vw] p-[1.8vw]"
          style={{ background: '#fff', border: '1px solid rgba(29,78,216,0.25)', boxShadow: '0 0.8vw 2vw rgba(11,29,51,0.06)' }}
        >
          <Tag kind="now" />
          <ul className="mt-[2.5vh] flex flex-col justify-around gap-[1.4vh]" style={{ minHeight: '75%' }}>
            {now.map((it) => (
              <li key={it} className="flex gap-[0.7vw]" style={{ fontSize: '1.02vw', color: '#0B1D33' }}>
                <span style={{ color: '#1D4ED8', fontWeight: 700 }}>✓</span>
                {it}
              </li>
            ))}
          </ul>
        </div>
        <div
          className="rounded-[0.7vw] p-[1.8vw]"
          style={{ background: 'rgba(11,29,51,0.02)', border: '1px dashed rgba(11,29,51,0.25)' }}
        >
          <span
            className="inline-flex items-center font-mono font-semibold uppercase rounded-full"
            style={{
              fontSize: '0.75vw',
              letterSpacing: '0.14em',
              padding: '0.35vw 0.9vw',
              background: 'rgba(11,29,51,0.06)',
              color: '#5B6B7F',
              border: '1px solid rgba(11,29,51,0.2)',
            }}
          >
            NOT YET — AND WE SAY SO
          </span>
          <ul className="mt-[2.5vh] flex flex-col justify-around gap-[1.4vh]" style={{ minHeight: '62%' }}>
            {not.map((it) => (
              <li key={it} className="flex gap-[0.7vw]" style={{ fontSize: '1.02vw', color: '#3D4E63' }}>
                <span style={{ color: '#5B6B7F' }}>○</span>
                {it}
              </li>
            ))}
          </ul>
          <p className="mt-[2vh]" style={{ fontSize: '0.95vw', lineHeight: 1.5, color: '#5B6B7F' }}>
            These gaps are the work plan, not fine print. Phase 1 of the
            roadmap exists to close them.
          </p>
        </div>
      </div>
    </Frame>
  );
}
