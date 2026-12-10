import { Frame, H1, blue, amber, paper } from '@/components/deck';

export default function Slide01() {
  return (
    <Frame dark pageNo="01" kicker="Product Vision — August 2026">
      <div className="flex-1 flex flex-col justify-center">
        <div className="flex items-center gap-[1vw] mb-[3vh]">
          <span
            className="font-mono uppercase"
            style={{
              fontSize: '0.95vw',
              letterSpacing: '0.24em',
              color: 'rgba(247,248,250,0.6)',
            }}
          >
            14 towns · New Jersey · Live in production
          </span>
        </div>
        <H1 dark>
          Manetta Listing Tracker
          <br />
          <span style={{ color: '#7FA4F5' }}>Teardown intelligence,</span>
          <br />
          not another listing portal.
        </H1>
        <p
          className="mt-[4vh] max-w-[52vw]"
          style={{ fontSize: '1.45vw', lineHeight: 1.55, color: 'rgba(247,248,250,0.75)' }}
        >
          A working decision system that finds credible teardown and value-add
          properties in premium New Jersey towns — and explains why each one
          surfaced — so investors stop living inside Zillow and Redfin.
        </p>
        <div className="mt-[6vh] flex items-center gap-[2.5vw]">
          {[
            ['14', 'towns monitored daily'],
            ['262', 'active tracked listings'],
            ['130', 'opportunities matched in the latest scan'],
          ].map(([n, l]) => (
            <div key={l} className="flex flex-col">
              <span
                className="font-extrabold font-mono"
                style={{ fontSize: '2.6vw', color: paper }}
              >
                {n}
              </span>
              <span style={{ fontSize: '0.95vw', color: 'rgba(247,248,250,0.55)' }}>{l}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-[0.8vw]">
        <span className="h-[0.35vh] w-[6vw]" style={{ background: blue }} />
        <span className="h-[0.35vh] w-[2vw]" style={{ background: amber }} />
        <span
          className="font-mono ml-[1vw]"
          style={{ fontSize: '0.85vw', color: 'rgba(247,248,250,0.45)' }}
        >
          Blue = built and live today · Amber = the road ahead
        </span>
      </div>
    </Frame>
  );
}
