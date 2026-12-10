import { Frame, H1, Tag, blue, amber } from '@/components/deck';

const flow = [
  ['1 · Ingest', 'Every morning the system pulls live for-sale inventory for all 14 towns from listing-data feeds; sold data is fetched on demand for comparables and town analytics.'],
  ['2 · Score', 'Each listing is scored on teardown language, structure age, lot size, and price vs. town economics; renovated and turnkey homes are auto-rejected.'],
  ['3 · Value', 'A valuation model estimates new-build sale value per town, subtracts purchase, construction, and soft costs, and attaches a profit estimate.'],
  ['4 · Serve', 'Results, notes, saves, and feedback are stored in the database and served to the mobile-first web app — with an AI assistant that can answer questions over all of it.'],
];

const stack = [
  ['Web app', 'React + TypeScript, mobile-first, grid/table/map views'],
  ['API server', 'Express.js REST API (Node.js)'],
  ['Database', 'PostgreSQL — listings, notes, saves, alerts, feedback, valuations'],
  ['AI layer', 'OpenAI-powered assistant with full property & market context'],
  ['Scheduler', 'Daily early-morning sweep + missed-run catch-up + manual refresh, overlap-protected'],
];

const apis = [
  'GET /api/listings — filtered, sorted opportunity feed',
  'GET /api/listings/:id/comparables — nearby solds, 0.5 mi / 6 mo',
  'GET /api/analytics/towns — per-town market stats',
  'POST /api/listings/:id/remove — rejection + reason feedback',
  'POST /api/training — teach the matcher with example properties',
];

export default function Slide14() {
  return (
    <Frame pageNo="08" kicker="Under the hood">
      <div className="mt-[2.5vh] flex items-end justify-between">
        <div>
          <H1>Real software, plainly explained.</H1>
          <p className="mt-[1.4vh] max-w-[46vw]" style={{ fontSize: '1.05vw', lineHeight: 1.5, color: '#5B6B7F' }}>
            A conventional, proven stack — nothing exotic to maintain — with
            the intelligence living in the scoring, valuation, and feedback
            logic.
          </p>
        </div>
        <Tag kind="now" />
      </div>
      <div className="flex-1 mt-[3vh] mb-[1.5vh] grid grid-cols-[1.25fr_1fr] gap-[2.2vw] min-h-0">
        <div className="flex flex-col gap-[1.4vh]">
          <p className="font-mono uppercase" style={{ fontSize: '0.8vw', letterSpacing: '0.18em', color: '#5B6B7F' }}>
            Daily data flow
          </p>
          <div className="flex-1 flex flex-col justify-between gap-[1.2vh]">
            {flow.map(([t, d]) => (
              <div
                key={t}
                className="rounded-[0.6vw] px-[1.3vw] py-[1.3vh]"
                style={{ background: '#fff', border: '1px solid rgba(11,29,51,0.1)', boxShadow: '0 0.5vw 1.4vw rgba(11,29,51,0.05)' }}
              >
                <p className="font-mono font-bold" style={{ fontSize: '0.95vw', color: blue }}>{t}</p>
                <p className="mt-[0.4vh]" style={{ fontSize: '0.98vw', lineHeight: 1.45, color: '#3D4E63' }}>{d}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-[1.4vh] min-h-0">
          <p className="font-mono uppercase" style={{ fontSize: '0.8vw', letterSpacing: '0.18em', color: '#5B6B7F' }}>
            Production stack
          </p>
          <div
            className="rounded-[0.6vw] px-[1.3vw] py-[1vh]"
            style={{ background: '#fff', border: '1px solid rgba(11,29,51,0.1)', boxShadow: '0 0.5vw 1.4vw rgba(11,29,51,0.05)' }}
          >
            {stack.map(([t, d], i) => (
              <div key={t} className="py-[1vh]" style={{ borderTop: i ? '1px solid rgba(11,29,51,0.07)' : undefined }}>
                <span className="font-bold" style={{ fontSize: '1vw' }}>{t}</span>
                <span style={{ fontSize: '0.92vw', color: '#5B6B7F' }}> — {d}</span>
              </div>
            ))}
          </div>
          <p className="font-mono uppercase mt-[0.6vh]" style={{ fontSize: '0.8vw', letterSpacing: '0.18em', color: '#5B6B7F' }}>
            REST API — representative endpoints
          </p>
          <div
            className="rounded-[0.6vw] px-[1.3vw] py-[1.1vh] flex-1 flex flex-col justify-around"
            style={{ background: 'rgba(11,29,51,0.03)', border: '1px dashed rgba(11,29,51,0.2)' }}
          >
            {apis.map((a) => (
              <p key={a} className="font-mono" style={{ fontSize: '0.82vw', color: '#3D4E63' }}>{a}</p>
            ))}
          </div>
        </div>
      </div>
      <p className="font-mono" style={{ fontSize: '0.85vw', color: amber }}>
        Known dependency: listing ingestion currently uses unofficial endpoints — moving to licensed feeds is Phase 1 (see Risks).
      </p>
    </Frame>
  );
}
