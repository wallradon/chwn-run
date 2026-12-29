import { ArrowUpRight, Clock3, Gauge, LockKeyhole, MapPin, Route, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { RunPost } from '../types';
import {
  formatDateNumber,
  formatMeasure,
  formatMonthShort,
  formatRelativeDay,
  formatTime,
} from '../lib/format';
import { AvatarStack } from './AvatarStack';

export function EventCard({ post }: { post: RunPost }) {
  const relative = formatRelativeDay(post.startsAt, post.timeZone);
  const soon = relative === 'วันนี้' || relative === 'พรุ่งนี้';
  const attendeeNote = post.isOwner ? 'คุณเป็นผู้ชวน' : post.joined ? 'คุณเข้าร่วมแล้ว' : 'กำลังไป';

  return (
    <Link className="event-card" to={`/posts/${post.id}`} aria-label={`ดูรายละเอียด ${post.title}`}>
      <div className="event-card__grid">
        <div className="event-card__date" aria-hidden="true">
          <span className="event-card__day">{formatDateNumber(post.startsAt, post.timeZone)}</span>
          <span className="event-card__month">{formatMonthShort(post.startsAt, post.timeZone)}</span>
        </div>

        <div className="event-card__body">
          <div className="event-card__badges">
            <span className={`badge ${soon ? 'badge--dark' : 'badge--soft'}`}>{relative}</span>
            <span className="badge badge--outline">
              {post.visibility === 'private' ? (
                <LockKeyhole size={11} strokeWidth={2.3} aria-hidden="true" />
              ) : (
                <Users size={12} strokeWidth={2.2} aria-hidden="true" />
              )}
              {post.visibility === 'private' ? 'ส่วนตัว' : 'สาธารณะ'}
            </span>
          </div>

          <h3 className="event-card__title">{post.title}</h3>

          <p className="event-card__location">
            <MapPin size={14} strokeWidth={2.1} aria-hidden="true" />
            <span>{post.location.name}</span>
          </p>

          <div className="event-card__specs">
            <span>
              <Clock3 size={14} aria-hidden="true" />
              {formatTime(post.startsAt, post.timeZone)}
            </span>
            <span>
              <Gauge size={14} aria-hidden="true" />
              {post.pace}
            </span>
            <span>
              <Route size={14} aria-hidden="true" />
              {formatMeasure(post)}
            </span>
          </div>

          <div className="event-card__footer">
            <div className="attendees">
              <AvatarStack participants={post.participants} />
              <span className="attendees__meta">
                <strong>{post.participantCount} คน</strong>
                <span>{attendeeNote}</span>
              </span>
            </div>
            <span className="event-card__arrow" aria-hidden="true">
              <ArrowUpRight size={17} />
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
