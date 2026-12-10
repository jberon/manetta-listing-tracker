import { Frame, Shot, Tag, H1 } from '@/components/deck';

export default function Slide06() {
  return (
    <Frame pageNo="06" kicker="Underwrite & collaborate">
      <div className="mt-[2vh] flex items-end justify-between">
        <div>
          <H1>Every property is a workspace.</H1>
          <p className="mt-[1.6vh] max-w-[48vw]" style={{ fontSize: '1.1vw', lineHeight: 1.5, color: '#5B6B7F' }}>
            Open a candidate and you get the full picture: investment rating,
            an editable teardown calculator, sold comparables, market context —
            and shared partner notes right on the page.
          </p>
        </div>
        <Tag kind="now" />
      </div>
      <div className="flex-1 mt-[3vh] grid grid-cols-[2fr_1fr] gap-[2.5vw] items-start min-h-0">
        <Shot
          src="/screens/property.jpg"
          alt="Property detail page with investment analysis and shared notes"
          caption="Property workspace — 10 Tioga Ave, Montville · 'Prime Investment'"
        />
        <ul className="flex flex-col gap-[1.8vh] mt-[1vh]">
          {[
            ['Editable economics', 'Adjust build cost, sale price, and fees; profit updates instantly'],
            ['Sold comparables', 'Recent nearby sales ground the new-build value estimate'],
            ['Shared notes', 'Each partner leaves named notes on any property'],
            ['Feedback loop', 'Removing a property teaches the system what a bad match looks like'],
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
