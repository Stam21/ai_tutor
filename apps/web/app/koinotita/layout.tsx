import { Gate } from './gate';
import './community.css';

export default function CommunityLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="com">
      <Gate>{children}</Gate>
    </div>
  );
}
