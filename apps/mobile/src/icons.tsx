// Icônes vectorielles (Lucide, dessinées en SVG) : aucune police à télécharger, elles s'affichent toujours.
// Les noms reprennent ceux de Feather déjà utilisés dans l'app.
import {
  Aperture, ArrowRight, Bell, Calendar, Camera, ChartColumn, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Circle, CircleAlert,
  CircleCheck, Clock, Ellipsis, Eye, EyeOff, FileText, House, Inbox, LayoutGrid, LogIn, LogOut, Mail, Monitor, Lock, Send, Shield,
  SquareCheck, Sun, Trash2, Settings, MapPin, User as UserIcon, Download, UserCheck, Users, X, type LucideIcon,
} from 'lucide-react-native';

const map = {
  aperture: Aperture, 'arrow-right': ArrowRight, bell: Bell, calendar: Calendar, camera: Camera, 'bar-chart-2': ChartColumn,
  'chevron-down': ChevronDown, 'chevron-left': ChevronLeft, 'chevron-right': ChevronRight, 'chevron-up': ChevronUp, circle: Circle,
  'alert-circle': CircleAlert, 'check-circle': CircleCheck, clock: Clock, 'more-horizontal': Ellipsis, eye: Eye, 'eye-off': EyeOff,
  'file-text': FileText, home: House, inbox: Inbox, grid: LayoutGrid, 'log-in': LogIn, 'log-out': LogOut, mail: Mail, monitor: Monitor,
  lock: Lock, send: Send, shield: Shield, 'check-square': SquareCheck, sun: Sun, 'user-check': UserCheck, users: Users, x: X, trash: Trash2, settings: Settings, pin: MapPin, user: UserIcon, download: Download,
} satisfies Record<string, LucideIcon>;
export type IconName = keyof typeof map;

export function Icon({ name, size = 20, color, style, strokeWidth = 2 }: { name: IconName; size?: number; color: string; style?: object; strokeWidth?: number }) {
  const C = map[name] ?? Circle;
  return <C size={size} color={color} strokeWidth={strokeWidth} style={style} />;
}
