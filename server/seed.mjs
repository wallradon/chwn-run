const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const BANGKOK_OFFSET = 7 * HOUR;

/**
 * Build a UTC ISO timestamp for a Chiang Mai wall-clock time, a number of
 * calendar days after "now" in Asia/Bangkok (UTC+7, no daylight saving).
 */
export function bangkokTimeAfter(now, daysAhead, hour, minute = 0) {
  const nowInBangkok = new Date(now.getTime() + BANGKOK_OFFSET);
  return new Date(
    Date.UTC(
      nowInBangkok.getUTCFullYear(),
      nowInBangkok.getUTCMonth(),
      nowInBangkok.getUTCDate() + daysAhead,
      hour - 7,
      minute,
    ),
  ).toISOString();
}

function member(id, name, joinedAt, isHost = false) {
  return { id, name, joinedAt, isHost };
}

/**
 * Starter posts so the map feels alive on first launch. The dates are relative
 * to the first run, and the private demo event uses the code "CHRUN70".
 */
export function createSeedPosts(now = new Date()) {
  const nowMs = now.getTime();
  const createdAt = new Date(nowMs - 3 * HOUR).toISOString();
  return [
    {
      id: 'ang-kaew-morning',
      title: 'ชวนวิ่งอ่างแก้ว มช',
      startsAt: bangkokTimeAfter(now, 1, 5, 45),
      details:
        'จ็อกกิ้งสบาย ๆ รอบอ่างแก้ว มช เป้าหมาย 5 กม. เริ่มพร้อมกันที่ลานด้านหน้า ไม่ทิ้งกัน มีพักหายใจและรอเพื่อนที่จุดเดิม ใครวิ่งช้าหรือเพิ่งเริ่มก็มาด้วยกันได้เลย',
      pace: '6:30–7:15 นาที/กม.',
      distanceKm: 5,
      durationMin: 45,
      location: {
        name: 'อ่างแก้ว มหาวิทยาลัยเชียงใหม่',
        address: 'แขวงศรีวิชัย อ.เมืองเชียงใหม่ จ.เชียงใหม่',
        lat: 18.8072871,
        lng: 98.9504459,
      },
      visibility: 'public',
      timeZone: 'Asia/Bangkok',
      hostName: 'พลอย',
      ownerId: 'seed-owner-ang-kaew',
      createdAt,
      participants: [
        member('seed-owner-ang-kaew', 'พลอย', createdAt, true),
        member('seed-mint', 'มิ้นท์', createdAt),
        member('seed-te', 'เต้', createdAt),
        member('seed-baimon', 'ใบหม่อน', createdAt),
        member('seed-nun', 'นุ่น', createdAt),
      ],
    },
    {
      id: 'nimman-long-run',
      title: 'Private Long Run สายนิมมาน',
      startsAt: bangkokTimeAfter(now, 2, 6, 0),
      details:
        'ลองระยะยาวแบบเป็นกันเองสำหรับกลุ่มเพื่อน 12 กม. ผ่านถนนสายนิมมานและรอบเมือง เราจะแบ่งเป็นสองกลุ่มตามความเร็ว คุยกันในกลุ่มก่อนเรื่องจุดพักและเส้นทางสุดท้าย เตรียมน้ำและพลังงานมาเองได้เลย',
      pace: '6:45–7:30 นาที/กม.',
      distanceKm: 12,
      durationMin: 90,
      location: {
        name: 'One Nimman (ลานกลาง)',
        address: 'ถนนนิมมานเหมินท์ ซอย 1 ต.สุเทพ อ.เมืองเชียงใหม่',
        lat: 18.8001262,
        lng: 98.9680725,
      },
      visibility: 'private',
      timeZone: 'Asia/Bangkok',
      // A fixed demo code for the seeded example; every newly created private
      // event gets an unpredictable server-generated code instead.
      joinCode: 'CHRUN70',
      hostName: 'โอ๊ต',
      ownerId: 'seed-owner-nimman',
      createdAt,
      participants: [
        member('seed-owner-nimman', 'โอ๊ต', createdAt, true),
        member('seed-pete', 'พีท', createdAt),
        member('seed-kaew', 'แก้ว', createdAt),
      ],
    },
    {
      id: 'tha-phae-tempo',
      title: 'Tempo 8K ประตูท่าแพ',
      startsAt: bangkokTimeAfter(now, 3, 17, 45),
      details:
        'วอร์ม 10 นาทีที่ลานประตูท่าแพ แล้ววิ่งเทมโปสม่ำเสมอ 8 กม. ไปตามถนนในเมืองเก่าและกลับมาที่ประตูท่าแพ กลุ่มนี้เน้นจังหวะนิ่ง ๆ แต่ยังมีจุดรวมพลทุก 2 กม. มือใหม่ที่อยากลองความเร็วก็มาได้',
      pace: '5:45–6:15 นาที/กม.',
      distanceKm: 8,
      durationMin: 48,
      location: {
        name: 'ประตูท่าแพ',
        address: 'ถนนท่าแพ ต.พระสิงห์ อ.เมืองเชียงใหม่ จ.เชียงใหม่',
        lat: 18.7877625,
        lng: 98.9932697,
      },
      visibility: 'public',
      timeZone: 'Asia/Bangkok',
      hostName: 'เจมส์',
      ownerId: 'seed-owner-tha-phae',
      createdAt,
      participants: [
        member('seed-owner-tha-phae', 'เจมส์', createdAt, true),
        member('seed-fah', 'ฟ้า', createdAt),
        member('seed-ton', 'ต้น', createdAt),
        member('seed-jane', 'เจน', createdAt),
      ],
    },
    {
      id: 'buak-haad-easy',
      title: 'Easy Run คุยกันยาว ๆ',
      startsAt: bangkokTimeAfter(now, 4, 6, 30),
      details:
        'วิ่งช้า ๆ รอบสวนหนองบวกหาด 6 กม. แบบคุยกันได้ทั้งทาง ไม่มีการจับเวลา ใครอยากเดินพักก็เดินได้ เป้าหมายคือได้ขยับร่างกายและได้เพื่อนใหม่ก่อนเริ่มวัน',
      pace: '7:15–8:00 นาที/กม.',
      distanceKm: 6,
      durationMin: 45,
      location: {
        name: 'สวนสาธารณะหนองบวกหาด',
        address: 'ถนนบุณยฤทธิ์ ต.พระสิงห์ อ.เมืองเชียงใหม่ จ.เชียงใหม่',
        lat: 18.782242,
        lng: 98.9794442,
      },
      visibility: 'public',
      timeZone: 'Asia/Bangkok',
      hostName: 'เฟิร์น',
      ownerId: 'seed-owner-buak-haad',
      createdAt,
      participants: [
        member('seed-owner-buak-haad', 'เฟิร์น', createdAt, true),
        member('seed-nam', 'น้ำ', createdAt),
        member('seed-boss', 'บอส', createdAt),
      ],
    },
    {
      id: 'cmu-convention-sunset',
      title: 'Sunset Recovery Run 4K',
      startsAt: bangkokTimeAfter(now, 6, 17, 30),
      details:
        'ปิดท้ายวันด้วยการวิ่งฟื้นตัวช้า ๆ รอบมหาวิทยาลัยเชียงใหม่ เริ่มที่ลานหน้าหอประชุมใหญ่ ใช้เวลาประมาณ 35 นาที ไม่เน้นความเร็ว เน้นหายใจสบายและยืดเหยียดหลังวิ่ง มาคนเดียวก็ไม่เหงา เพราะเราจะวิ่งเป็นกลุ่มเดียวกัน',
      pace: '7:30–8:30 นาที/กม.',
      distanceKm: 4,
      durationMin: 35,
      location: {
        name: 'ลานหน้าหอประชุมใหญ่ มช',
        address: 'ศูนย์ประชุมมหาวิทยาลัยเชียงใหม่ ต.สุเทพ อ.เมืองเชียงใหม่',
        lat: 18.7921731,
        lng: 98.9665177,
      },
      visibility: 'public',
      timeZone: 'Asia/Bangkok',
      hostName: 'นาวิน',
      ownerId: 'seed-owner-sunset',
      createdAt,
      participants: [
        member('seed-owner-sunset', 'นาวิน', createdAt, true),
        member('seed-ing', 'อิง', createdAt),
        member('seed-pluem', 'ปลื้ม', createdAt),
        member('seed-mos', 'มอส', createdAt),
        member('seed-ais', 'ไอซ์', createdAt),
        member('seed-kwan', 'ขวัญ', createdAt),
      ],
    },
  ];
}
