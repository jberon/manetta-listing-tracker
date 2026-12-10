import { Frame, H1, blue, paper } from '@/components/deck';

export default function Slide08() {
  return (
    <Frame dark pageNo="09" kicker="The wedge">
      <div className="flex-1 flex flex-col justify-center">
        <p
          className="font-mono uppercase"
          style={{ fontSize: '1vw', letterSpacing: '0.22em', color: '#7FA4F5' }}
        >
          One job, done exceptionally well
        </p>
        <H1 dark>
          Find a credible teardown candidate
          <br />
          and decide in <span style={{ color: '#7FA4F5' }}>ten minutes</span>
          <br />
          whether it deserves real diligence.
        </H1>
        <div className="mt-[5vh] grid grid-cols-3 gap-[2.5vw] max-w-[70vw]">
          {[
            ['Hours → minutes', 'Daily portal-scrolling across 14 towns collapses into one ranked list.'],
            ['Explainable, not magic', 'Every match states its reason. Trust comes from transparency, not scores alone.'],
            ['Workflow, not feed', 'Save, annotate, underwrite, reject — the decision happens inside the tool.'],
          ].map(([t, d]) => (
            <div key={t} className="pl-[1vw]" style={{ borderLeft: `0.2vw solid ${blue}` }}>
              <p className="font-bold" style={{ fontSize: '1.25vw', color: paper }}>
                {t}
              </p>
              <p className="mt-[0.8vh]" style={{ fontSize: '1vw', lineHeight: 1.5, color: 'rgba(247,248,250,0.65)' }}>
                {d}
              </p>
            </div>
          ))}
        </div>
      </div>
    </Frame>
  );
}
