export type KaraokeRoomSize = 'small' | 'medium' | 'large'
export type KaraokeBudgetTier = 'eco' | 'mid' | 'vip'
export type KaraokeGenre = 'family' | 'remix' | 'all'

export interface KaraokeRecommendation {
  title: string
  quoteLabel: string
  specs: string[]
  advice: string
}

const ROOM_LABELS: Record<KaraokeRoomSize, string> = {
  small: '<20m²',
  medium: '20-35m²',
  large: '>35m²',
}

const BUDGET_LABELS: Record<KaraokeBudgetTier, string> = {
  eco: 'Tiết kiệm',
  mid: 'Phổ thông bán chạy',
  vip: 'Cao cấp',
}

const GENRE_LABELS: Record<KaraokeGenre, string> = {
  family: 'Gia đình / Bolero',
  remix: 'Remix / Dance',
  all: 'Đa năng',
}

export function buildKaraokeRecommendation(
  room: KaraokeRoomSize,
  budget: KaraokeBudgetTier,
  genre: KaraokeGenre,
): KaraokeRecommendation {
  const needsStrongBass = genre === 'remix'
  const genreNote =
    genre === 'remix'
      ? ' Nên phối thêm loa sub ARF SA15 để dải trầm sâu và chắc tiếng khi mở nhạc Remix / Dance.'
      : genre === 'all'
        ? ' Có thể lưu sẵn các preset riêng cho nghe nhạc vàng và hát karaoke cuối tuần trên vang số.'
        : ' Tinh chỉnh ưu tiên trung âm ấm, sáng lời và hát nhẹ hơi cho các thành viên gia đình.'

  if (room === 'small' || budget === 'eco') {
    return {
      title: 'Cấu hình ARF gọn cho phòng dưới 20m²',
      quoteLabel: 'Báo giá trọn gói qua Zalo',
      specs: [
        'Loa full ARF FS12 hoặc ARF X12Pro tùy độ nhạy và không gian treo loa',
        'Vang số DSP ARF VX330PRO hỗ trợ cắt hú và tối ưu giọng hát',
        'Phối ghép công suất phù hợp trở kháng, hạn chế méo tiếng',
        ...(needsStrongBass ? ['Tùy chọn bổ sung loa sub ARF SA15 nếu muốn tiếng trầm uy lực hơn'] : ['Miễn phí tư vấn bố trí vị trí loa tránh dội âm phòng kín']),
      ],
      advice: `Phù hợp phòng khách nhỏ hoặc căn hộ dưới 20m².${genreNote}`,
    }
  }

  if (budget === 'vip' || room === 'large') {
    return {
      title: 'Cấu hình ARF công suất lớn cho phòng trên 35m²',
      quoteLabel: 'Báo giá trọn gói qua Zalo',
      specs: [
        'Loa full ARF X12Pro phủ âm rộng, giọng hát rõ và dày tiếng',
        'Main công suất 4 kênh ARF NX4-800 (800W/kênh ở 8Ω) kéo khỏe loa full và sub',
        'Vang số DSP ARF VX660 lưu nhiều chế độ hát và nghe nhạc',
        'Loa sub ARF SA15 tăng lực dải trầm cho phòng mở hoặc quán cafe',
      ],
      advice: `Thiết kế cho phòng khách lớn, không gian mở hoặc quán cafe acoustic trên 35m².${genreNote}`,
    }
  }

  return {
    title: 'Cấu hình ARF tiêu chuẩn cho phòng 20–35m²',
    quoteLabel: 'Báo giá trọn gói qua Zalo',
    specs: [
      '01 cặp loa full ARF X12Pro (400W AES ở 8Ω) hát sáng rõ, cân đối dải tần',
      'Main công suất 4 kênh ARF NX4-800 (800W/kênh ở 8Ω) dư headroom ổn định',
      'Vang số DSP ARF VX330PRO hoặc VX660 căn chỉnh chống hú tận nhà',
      ...(needsStrongBass ? ['Bổ sung loa sub ARF SA15 đáp ứng tốt nhạc Remix / Dance'] : ['Khảo sát thực tế vị trí đặt loa và nghe thử trực tiếp tại showroom']),
    ],
    advice: `Cấu hình ARF cân bằng cho phòng khách nhà phố phổ biến tại Quảng Ngãi.${genreNote}`,
  }
}

export function buildCalculatorZaloHref(
  room: KaraokeRoomSize,
  budget: KaraokeBudgetTier,
  genre: KaraokeGenre,
  recommendation: KaraokeRecommendation,
  phone = '0934995657',
): string {
  const digits = phone.replace(/\D/g, '') || '0934995657'
  const text = `Xin chào Tiến Đạt Audio! Tôi quan tâm ${recommendation.title} (Phòng: ${ROOM_LABELS[room]}, Phân khúc: ${BUDGET_LABELS[budget]}, Gu nhạc: ${GENRE_LABELS[genre]}). Nhờ showroom tư vấn phối ghép ARF và báo giá trọn gói lắp đặt tận nơi.`
  return `https://zalo.me/${digits}?text=${encodeURIComponent(text)}`
}
