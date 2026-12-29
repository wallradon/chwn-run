import { ArrowUpRight, CalendarDays, Gauge, MapPin, Route, X } from 'lucide-react';
import type { RunPost } from '../types';
import { formatDateShort, formatMeasure, formatTime } from '../lib/format';
import { AvatarStack } from './AvatarStack';

interface MapPreviewCardProps {
  post: RunPost;
  onClose: () => void;
  onOpen: (id: string) => void;
}

export function MapPreviewCard({ post, onClose, onOpen }: MapPreviewCardProps) {
  return (
    <article className="map-preview" aria-label={`ตัวอย่างกิจกรรม ${post.title}`}>
      <button className="map-preview__close" type="button" onClick={onClose} aria-label="ปิดตัวอย่างกิจกรรม">
        <X size={16} aria-hidden="true" />
      </button>
      <div className="event-card__badges">
        <span className="badge badge--dark">{post.visibility === 'private' ? 'ส่วนตัว' : 'สาธารณะ'}</span>
        <span className="badge badge--soft">
          {post.isOwner ? 'คุณเป็นผู้ชวน' : post.joined ? 'คุณเข้าร่วมแล้ว' : 'เปิดรับผู้เข้าร่วม'}
        </span>
      </div>
      <h3 className="map-preview__title">{post.title}</h3>
      <p className="map-preview__place">
        <MapPin size={14} aria-hidden="true" />
        <span>{post.location.name}</span>
      </p>
      <div className="map-preview__facts">
        <span>
          <CalendarDays size={14} aria-hidden="true" />
          {formatDateShort(post.startsAt, post.timeZone)} ·{' '}
          {formatTime(post.startsAt, post.timeZone).replace(' น.', '')}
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
      <div className="map-preview__footer">
        <div className="attendees">
          <AvatarStack participants={post.participants} />
          <span className="attendees__meta">
            <strong>{post.participantCount} คน</strong>
            <span>กำลังไปด้วยกัน</span>
          </span>
        </div>
        <button className="button button--dark button--small" type="button" onClick={() => onOpen(post.id)}>
          ดูรายละเอียด
          <ArrowUpRight size={16} aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}
