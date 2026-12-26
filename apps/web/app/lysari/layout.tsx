import './lysari.css';

/** Everything in the Λυσάρι gets the plain, dense look of a problem list. */
export default function LysariLayout({ children }: { children: React.ReactNode }) {
  return <div className="lc">{children}</div>;
}
