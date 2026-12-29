import type { Participant } from '../types';
import { getInitials } from '../lib/format';

const SHADES = ['#11110f', '#2d2c29', '#484641', '#62605a'];

function shadeFor(name: string): string {
  let total = 0;
  for (const character of name) total += character.codePointAt(0) ?? 0;
  return SHADES[total % SHADES.length];
}

interface AvatarStackProps {
  participants: Pick<Participant, 'name'>[];
  size?: 'md' | 'lg';
  max?: number;
}

export function AvatarStack({ participants, size = 'md', max = 3 }: AvatarStackProps) {
  const shown = participants.slice(0, max);
  const remaining = Math.max(0, participants.length - max);
  return (
    <span
      className={`avatar-stack avatar-stack--${size}`}
      role="img"
      aria-label={`ผู้เข้าร่วม ${participants.length} คน`}
    >
      {shown.map((participant, index) => (
        <span
          className="avatar"
          key={`${participant.name}-${index}`}
          style={{ backgroundColor: shadeFor(participant.name) }}
          aria-hidden="true"
          title={participant.name}
        >
          {getInitials(participant.name)}
        </span>
      ))}
      {remaining > 0 && (
        <span className="avatar avatar--more" aria-hidden="true">
          +{remaining}
        </span>
      )}
    </span>
  );
}
