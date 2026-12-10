import { Frame, H1, blue } from '@/components/deck';

const rows = [
  ['Audience', 'Homebuyers', 'Data analysts & wholesalers', 'Teardown / value-add investors'],
  ['Unit of work', 'A listing to fall in love with', 'A record in a bulk export', 'A decision with a reason attached'],
  ['Teardown signals', 'Absent', 'Generic distress flags', 'Purpose-built scoring & exclusions'],
  ['Underwriting', 'None', 'Separate spreadsheet', 'Editable pro-forma on every property'],
  ['Collaboration', 'Share a link', 'CSV hand-offs', 'Shared notes & saved pipeline'],
];

export default function Slide09() {
  return (
    <Frame pageNo="11" kicker="Differentiation">
      <div className="mt-[3vh]">
        <H1>Between the portals and the data platforms.</H1>
        <p className="mt-[1.6vh] max-w-[50vw]" style={{ fontSize: '1.1vw', lineHeight: 1.5, color: '#5B6B7F' }}>
          Consumer portals optimize for browsing; investor data platforms
          optimize for bulk lists. Neither owns the moment of decision for a
          specific niche. Manetta does — starting with teardowns.
        </p>
      </div>
      <div className="flex-1 mt-[3.5vh]">
        <div
          className="rounded-[0.7vw] overflow-hidden"
          style={{ border: '1px solid rgba(11,29,51,0.12)', background: '#fff', boxShadow: '0 0.8vw 2vw rgba(11,29,51,0.07)' }}
        >
          <div className="grid grid-cols-4" style={{ background: '#0B1D33' }}>
            {['', 'Consumer portals', 'Bulk data tools', 'Manetta'].map((h, i) => (
              <div
                key={h || 'blank'}
                className="px-[1.4vw] py-[2vh] font-bold"
                style={{
                  fontSize: '1.05vw',
                  color: i === 3 ? '#7FA4F5' : 'rgba(247,248,250,0.85)',
                }}
              >
                {h}
              </div>
            ))}
          </div>
          {rows.map(([label, a, b, c], r) => (
            <div key={label} className="grid grid-cols-4" style={{ background: r % 2 ? 'rgba(11,29,51,0.025)' : '#fff' }}>
              <div className="px-[1.4vw] py-[2.6vh] font-mono uppercase" style={{ fontSize: '0.8vw', letterSpacing: '0.1em', color: '#5B6B7F', alignSelf: 'center' }}>
                {label}
              </div>
              {[a, b, c].map((cell, i) => (
                <div
                  key={i}
                  className="px-[1.4vw] py-[2.6vh] flex items-center"
                  style={{
                    fontSize: '0.98vw',
                    lineHeight: 1.4,
                    color: i === 2 ? '#0B1D33' : '#5B6B7F',
                    fontWeight: i === 2 ? 600 : 400,
                    background: i === 2 ? 'rgba(29,78,216,0.05)' : undefined,
                    borderLeft: i === 2 ? `0.15vw solid ${blue}` : undefined,
                  }}
                >
                  {cell}
                </div>
              ))}
            </div>
          ))}
        </div>
        <p className="mt-[1.5vh] font-mono" style={{ fontSize: '0.85vw', color: 'rgba(11,29,51,0.45)' }}>
          Category comparison by product focus; individual tools vary.
        </p>
      </div>
    </Frame>
  );
}
