import { Frame, H1, blue, paper } from '@/components/deck';

const models = [
  ['Pro subscription', 'Per-seat SaaS for small investment teams: scoring, underwriting, pipeline.'],
  ['Team / brokerage tier', 'Multi-user workspaces for builders, agents, and investor groups.'],
  ['Data & feasibility add-ons', 'Premium zoning, permit, and comp layers priced per market.'],
];

export default function Slide13() {
  return (
    <Frame dark pageNo="15" kicker="The invitation">
      <div className="flex-1 flex flex-col justify-center">
        <H1 dark>
          A working product.
          <br />
          A focused wedge.
          <br />
          <span style={{ color: '#7FA4F5' }}>Room to build a category.</span>
        </H1>
        <p className="mt-[3vh] max-w-[50vw]" style={{ fontSize: '1.25vw', lineHeight: 1.55, color: 'rgba(247,248,250,0.72)' }}>
          We&rsquo;re looking for partners who know this space — investors,
          builders, brokers, and data providers — to shape Phase 1 with us:
          licensed data, real accounts, and the first paying teams.
        </p>
        <div className="mt-[5vh]">
          <p className="font-mono uppercase" style={{ fontSize: '0.85vw', letterSpacing: '0.2em', color: 'rgba(247,248,250,0.5)' }}>
            Candidate business models — to be validated with partners
          </p>
          <div className="mt-[1.8vh] grid grid-cols-3 gap-[2vw] max-w-[72vw]">
            {models.map(([t, d]) => (
              <div key={t} className="pl-[1vw]" style={{ borderLeft: `0.2vw solid ${blue}` }}>
                <p className="font-bold" style={{ fontSize: '1.15vw', color: paper }}>{t}</p>
                <p className="mt-[0.6vh]" style={{ fontSize: '0.95vw', lineHeight: 1.45, color: 'rgba(247,248,250,0.6)' }}>{d}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="font-mono" style={{ fontSize: '0.9vw', color: 'rgba(247,248,250,0.45)' }}>
        Manetta Listing Tracker · Product vision, August 2026 · Live product available for demo
      </p>
    </Frame>
  );
}
