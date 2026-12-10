import { Frame, Shot, Tag, H1 } from '@/components/deck';

export default function Slide04() {
  return (
    <Frame pageNo="04" kicker="The product today">
      <div className="mt-[2vh] flex items-end justify-between">
        <div>
          <H1>An explainable shortlist, refreshed daily.</H1>
          <p className="mt-[1.6vh] max-w-[48vw]" style={{ fontSize: '1.1vw', lineHeight: 1.5, color: '#5B6B7F' }}>
            Filter by town, price, signal level, and projected upside. Grid,
            table, and map views. Every property carries a plain-English
            reason for why it surfaced.
          </p>
        </div>
        <Tag kind="now" />
      </div>
      <div className="flex-1 mt-[3vh] grid grid-cols-[2fr_1fr] gap-[2.5vw] items-start min-h-0">
        <Shot
          src="/screens/dashboard.jpg"
          alt="Manetta dashboard with ranked investment listings"
          caption="Live dashboard — actual product, August 27, 2026"
        />
        <ul className="flex flex-col gap-[1.8vh] mt-[1vh]">
          {[
            ['Signal scoring', 'Keyword, age, lot, and price signals ranked as Prime / Strong / Standard'],
            ['Est. profit potential', 'New-build value vs. all-in cost, on every card'],
            ['Auto + manual refresh', 'Scheduled daily sweep, one-click refresh, live status'],
            ['Alerts & export', 'New-match alerts and one-click CSV export'],
          ].map(([t, d]) => (
            <li key={t} className="pl-[1vw]" style={{ borderLeft: '0.2vw solid #1D4ED8' }}>
              <p className="font-bold" style={{ fontSize: '1.1vw' }}>{t}</p>
              <p style={{ fontSize: '0.95vw', lineHeight: 1.45, color: '#5B6B7F' }}>{d}</p>
            </li>
          ))}
        </ul>
      </div>
    </Frame>
  );
}
