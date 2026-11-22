/** The middle of the city a business in each time zone is most likely in, for a map's first look and for demo places. */
const CITY_CENTRE: Record<string, [number, number]> = {
  'Europe/London': [51.5074, -0.1278], 'Europe/Dublin': [53.3498, -6.2603], 'Europe/Paris': [48.8566, 2.3522], 'Europe/Berlin': [52.52, 13.405],
  'Europe/Madrid': [40.4168, -3.7038], 'Europe/Rome': [41.9028, 12.4964], 'Europe/Amsterdam': [52.3676, 4.9041], 'Europe/Lisbon': [38.7223, -9.1393],
  'Europe/Stockholm': [59.3293, 18.0686], 'Europe/Zurich': [47.3769, 8.5417], 'Europe/Istanbul': [41.0082, 28.9784], 'Europe/Warsaw': [52.2297, 21.0122],
  'America/New_York': [40.7128, -74.006], 'America/Chicago': [41.8781, -87.6298], 'America/Denver': [39.7392, -104.9903], 'America/Los_Angeles': [34.0522, -118.2437],
  'America/Toronto': [43.6532, -79.3832], 'America/Vancouver': [49.2827, -123.1207], 'America/Mexico_City': [19.4326, -99.1332], 'America/Sao_Paulo': [-23.5505, -46.6333],
  'America/Argentina/Buenos_Aires': [-34.6037, -58.3816], 'Asia/Dubai': [25.2048, 55.2708], 'Asia/Karachi': [24.8607, 67.0011], 'Asia/Kolkata': [28.6139, 77.209],
  'Asia/Dhaka': [23.8103, 90.4125], 'Asia/Singapore': [1.3521, 103.8198], 'Asia/Tokyo': [35.6762, 139.6503], 'Asia/Seoul': [37.5665, 126.978],
  'Asia/Shanghai': [31.2304, 121.4737], 'Asia/Hong_Kong': [22.3193, 114.1694], 'Asia/Riyadh': [24.7136, 46.6753], 'Africa/Cairo': [30.0444, 31.2357],
  'Africa/Lagos': [6.5244, 3.3792], 'Africa/Johannesburg': [-26.2041, 28.0473], 'Africa/Nairobi': [-1.2921, 36.8219], 'Australia/Sydney': [-33.8688, 151.2093],
  'Australia/Melbourne': [-37.8136, 144.9631], 'Pacific/Auckland': [-36.8485, 174.7633],
};

export function cityCentre(timezone: string | undefined): [number, number] | undefined {
  return timezone ? CITY_CENTRE[timezone] : undefined;
}
