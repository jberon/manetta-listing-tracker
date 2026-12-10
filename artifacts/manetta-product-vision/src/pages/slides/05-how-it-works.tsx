import { Frame, H1, blue, amber } from '@/components/deck';

const steps = [
  {
    n: 'A',
    t: 'Sweep',
    d: 'Every day, pull fresh for-sale inventory across all 14 towns from live listing data.',
  },
  {
    n: 'B',
    t: 'Score',
    d: 'Match teardown language ("as-is", "value in the land", "cash only"), structure age, lot size, and price-vs-town economics.',
  },
  {
    n: 'C',
    t: 'Reject',
    d: 'Filter out likely move-in-ready homes and renovated properties so the list stays short and credible.',
  },
  {
    n: 'D',
    t: 'Explain',
    d: 'Attach a human-readable opportunity reason and an editable teardown pro-forma to every survivor.',
  },
];

export default function Slide05() {
  return (
    <Frame pageNo="05" kicker="How it works">
      <div className="mt-[4vh]">
        <H1>
          From ~300 raw listings a day
          <br />
          to a list worth reading.
        </H1>
      </div>
      <div className="flex-1 flex items-center">
        <div className="w-full grid grid-cols-4 gap-[1.8vw]">
          {steps.map((s, i) => (
            <div key={s.n} className="relative">
              <div
                className="rounded-[0.7vw] p-[1.4vw] h-full"
                style={{
                  background: '#fff',
                  border: '1px solid rgba(11,29,51,0.1)',
                  boxShadow: '0 0.8vw 2vw rgba(11,29,51,0.07)',
                }}
              >
                <span
                  className="inline-flex items-center justify-center font-mono font-bold rounded-[0.3vw]"
                  style={{
                    width: '2.2vw',
                    height: '2.2vw',
                    fontSize: '1.1vw',
                    background: i === 3 ? 'rgba(217,119,6,0.12)' : 'rgba(29,78,216,0.1)',
                    color: i === 3 ? amber : blue,
                  }}
                >
                  {s.n}
                </span>
                <h3 className="font-bold mt-[1.6vh]" style={{ fontSize: '1.4vw' }}>
                  {s.t}
                </h3>
                <p className="mt-[1vh]" style={{ fontSize: '1vw', lineHeight: 1.5, color: '#5B6B7F' }}>
                  {s.d}
                </p>
              </div>
              {i < 3 && (
                <span
                  className="absolute top-1/2 -right-[1.35vw] font-bold"
                  style={{ fontSize: '1.4vw', color: 'rgba(11,29,51,0.3)', transform: 'translateY(-50%)' }}
                >
                  →
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
      <p className="font-mono" style={{ fontSize: '0.95vw', color: '#5B6B7F' }}>
        Latest sweep: 130 opportunities matched from ~300 active listings across 14 towns — a shortlist, not a firehose.
      </p>
    </Frame>
  );
}
