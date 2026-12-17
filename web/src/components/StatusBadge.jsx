import {
  ArchiveIcon,
  CheckCircleIcon,
  ClockIcon,
  PenIcon,
  XCircleIcon,
} from './Icons.jsx';

const CONFIG_BY_VALUE = {
  Effective: { variant: 'badge-ok', Icon: CheckCircleIcon },
  Closed: { variant: 'badge-ok', Icon: CheckCircleIcon },
  Acceptable: { variant: 'badge-ok', Icon: CheckCircleIcon },
  A: { variant: 'badge-ok', Icon: CheckCircleIcon },
  Pass: { variant: 'badge-ok', Icon: CheckCircleIcon },
  'In review': { variant: 'badge-warn', Icon: ClockIcon },
  'Root cause found': { variant: 'badge-info', Icon: ClockIcon },
  Open: { variant: 'badge-warn', Icon: ClockIcon },
  Draft: { variant: 'badge-muted', Icon: PenIcon },
  Obsolete: { variant: 'badge-muted', Icon: ArchiveIcon },
  'Not acceptable': { variant: 'badge-danger', Icon: XCircleIcon },
  N: { variant: 'badge-danger', Icon: XCircleIcon },
  Fail: { variant: 'badge-danger', Icon: XCircleIcon },
};

export default function StatusBadge({ value }) {
  const label = value || 'Pending';
  const { variant, Icon } = CONFIG_BY_VALUE[label] || { variant: 'badge-muted', Icon: ClockIcon };
  return (
    <span className={`badge ${variant}`}>
      <Icon size={12} />
      {label}
    </span>
  );
}
