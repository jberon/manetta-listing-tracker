import { Frame, Shot, Tag, H1 } from '@/components/deck';

export default function Slide07() {
  return (
    <Frame pageNo="07" kicker="Market context">
      <div className="mt-[2vh] flex items-end justify-between">
        <div>
          <H1>Town-level intelligence, side by side.</H1>
          <p className="mt-[1.6vh] max-w-[48vw]" style={{ fontSize: '1.1vw', lineHeight: 1.5, color: '#5B6B7F' }}>
            Compare live inventory, average price, price-per-sqft, and lot
            sizes across all 14 towns — plus recent sold activity and tracked
            projects — without leaving the app.
          </p>
        </div>
        <Tag kind="now" />
      </div>
      <div className="flex-1 mt-[3vh] grid grid-cols-[2fr_1fr] gap-[2.5vw] items-start min-h-0">
        <Shot
          src="/screens/insights.jpg"
          alt="Market insights comparing 14 New Jersey towns"
          caption="Town Insights — live data, August 27, 2026"
        />
        <div className="flex flex-col gap-[2vh] mt-[1vh]">
          <p style={{ fontSize: '1.05vw', lineHeight: 1.55, color: '#3D4E63' }}>
            This is where a raw candidate becomes a thesis: is $2.0M for a
            Bernardsville lot cheap or rich? What did comparable teardowns
            actually sell for?
          </p>
          <div
            className="rounded-[0.7vw] p-[1.3vw]"
            style={{ background: 'rgba(29,78,216,0.06)', border: '1px solid rgba(29,78,216,0.18)' }}
          >
            <p className="font-mono uppercase" style={{ fontSize: '0.8vw', letterSpacing: '0.16em', color: '#1D4ED8' }}>
              Also built in
            </p>
            <ul className="mt-[1vh] flex flex-col gap-[0.8vh]" style={{ fontSize: '1vw', color: '#3D4E63' }}>
              <li>· AI assistant for property &amp; market questions</li>
              <li>· Sales-history charts per town</li>
              <li>· Saved properties &amp; alert notifications</li>
              <li>· Training mode that improves matching</li>
            </ul>
          </div>
        </div>
      </div>
    </Frame>
  );
}
