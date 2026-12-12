// Professional line-icon set (Lucide) behind the Ionicons API used across the app.
// `glyphMap` is kept for type-checking the icon names; rendering is done with Lucide.
import React from 'react';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';
import { useApp } from '@/store';
import { Ionicons as Ion, MaterialCommunityIcons as Mci } from '@expo/vector-icons';
import {
  Activity, Archive, ArrowLeft, ArrowRight, BatteryCharging, BatteryMedium, BedDouble, Bell, BellOff, BriefcaseMedical, Building2,
  Calendar, Camera, ChartColumn, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Circle, CircleAlert, CircleCheck, CircleDot,
  CircleHelp, CirclePlus, CircleX, ClipboardList, Clock, CloudDownload, CloudUpload, CodeXml, Cpu, Download, Eye, EyeOff, FileText, Fingerprint,
  FlaskConical, Footprints, Gauge, Gem, GraduationCap, GitCommitHorizontal, GitCompare, Hand, Heart, House, Image, Images, Info, Keyboard, KeyRound, Languages,
  LayoutGrid, Leaf, LifeBuoy, Link, LocateFixed, Lock, LockOpen, LogIn, LogOut, Mail, MailOpen, Map, MapPin, MessageCircle, MessageCircleMore,
  MessagesSquare, Mic, Moon, Navigation, Network, Pause, PawPrint, Phone, Pill, Play, Plus, Power, QrCode, Radio, RefreshCcw, RefreshCw, Scale,
  ScanLine, Search, Send, Server, Settings, ShieldCheck, ShieldHalf, SlidersHorizontal, Smartphone, Sparkles, Square, SquarePen, Stethoscope, Sun,
  SwitchCamera, Syringe, Thermometer, Tractor, Trash2, TriangleAlert, Undo2, User, Users, Video, Volume2, Warehouse, Wifi, WifiOff, Globe, Signal, X, Zap, List, type LucideIcon,
} from 'lucide-react-native';

const MAP: Record<string, LucideIcon> = {
  add: Plus, 'add-circle': CirclePlus, 'alert-circle': CircleAlert, analytics: ChartColumn, apps: LayoutGrid, archive: Archive,
  'arrow-back': ArrowLeft, 'arrow-forward': ArrowRight, 'arrow-undo': Undo2, bed: BedDouble, business: Building2,
  calendar: Calendar, call: Phone, camera: Camera, 'camera-reverse': SwitchCamera, 'chatbubble-ellipses': MessageCircleMore, chatbubbles: MessagesSquare,
  checkmark: Check, 'checkmark-circle': CircleCheck, 'checkmark-done': CheckCheck, 'chevron-back': ChevronLeft, 'chevron-forward': ChevronRight,
  'chevron-up': ChevronUp, 'chevron-down': ChevronDown, clipboard: ClipboardList, close: X, 'close-circle': CircleX, 'cloud-download': CloudDownload,
  'cloud-upload': CloudUpload, code: CodeXml, 'code-download': Download, 'code-slash': CodeXml, create: SquarePen, diamond: Gem, 'document-text': FileText,
  download: Download, ellipse: Circle, exit: LogOut, eye: Eye, 'eye-off': EyeOff, 'finger-print': Fingerprint, flask: FlaskConical, footsteps: Footprints,
  'git-commit': GitCommitHorizontal, 'git-compare': GitCompare, 'git-network': Network, grid: LayoutGrid, 'hand-left': Hand, 'hardware-chip': Cpu,
  home: House, image: Image, images: Images, 'information-circle': Info, key: KeyRound, keypad: Keyboard, language: Languages, leaf: Leaf, link: Link,
  locate: LocateFixed, location: MapPin, 'lock-closed': Lock, 'lock-open': LockOpen, 'log-in': LogIn, 'log-out': LogOut, mail: Mail, 'mail-unread': MailOpen,
  map: Map, 'map-outline': Map, medical: Stethoscope, medkit: BriefcaseMedical, mic: Mic, moon: Moon, navigate: Navigation, notifications: Bell,
  'notifications-off': BellOff, options: SlidersHorizontal, paw: PawPrint, people: Users, person: User, 'phone-portrait': Smartphone, power: Power,
  pulse: Activity, 'qr-code': QrCode, 'radio-button-on': CircleDot, radio: Radio, refresh: RefreshCw, 'refresh-circle': RefreshCw, scale: Scale,
  scan: ScanLine, search: Search, send: Send, server: Server, settings: Settings, 'shield-checkmark': ShieldCheck, 'shield-half': ShieldHalf,
  sparkles: Sparkles, speedometer: Gauge, sunny: Sun, sync: RefreshCcw, thermometer: Thermometer, time: Clock, 'trash': Trash2, walk: Footprints,
  warning: TriangleAlert, videocam: Video, 'volume-high': Volume2, heart: Heart, 'help-buoy': LifeBuoy, 'help-circle': CircleHelp, 'logo-whatsapp': MessageCircle,
  'battery-charging': BatteryCharging, 'battery-half': BatteryMedium, 'battery-dead': BatteryMedium, stop: Square, pause: Pause, play: Play,
  'pause-circle': Pause, 'play-circle': Play, earth: Map, female: User, male: User, flash: Zap, 'flash-off': Zap, 'ellipse-outline': Circle,
  // MaterialCommunityIcons names used in the app
  school: GraduationCap,
  wifi: Wifi, 'wifi-off': WifiOff, 'cloud-offline': WifiOff, 'cloud-offline-outline': WifiOff, cellular: Signal, globe: Globe, list: List,
  barn: Warehouse, 'heart-pulse': Activity, needle: Syringe, pill: Pill, tractor: Tractor, stethoscope: Stethoscope,
};

type Props = { name: string; size?: number; color?: string; style?: StyleProp<TextStyle | ViewStyle> };

function resolve(name: string) {
  return MAP[name] ?? MAP[name.replace(/-outline$/, '')] ?? MAP[name.replace(/-(outline|sharp)$/, '')];
}

const DIRECTIONAL = /^(arrow|chevron)-(back|forward)|^(exit|log-in|log-out|send)/;

function make(Fallback: React.ComponentType<any>, strokeFilled: string[] = []) {
  function Icon({ name, size = 22, color = '#0F172A', style: given }: Props) {
    const rtl = useApp((s) => s.settings.lang === 'ar');
    const L = resolve(name);
    // "back" points right and "forward" points left in Arabic
    const style = (rtl && DIRECTIONAL.test(name) ? [given, { transform: [{ scaleX: -1 }] }] : given) as Props['style'];
    if (!L) return <Fallback name={name} size={size} color={color} style={style} />;
    // Ionicons "filled" names (no -outline) map to a slightly heavier stroke for the active states
    const filled = !name.endsWith('-outline') && strokeFilled.length >= 0;
    return <L size={size} color={color} strokeWidth={filled ? 2.1 : 1.75} style={style as StyleProp<ViewStyle>} />;
  }
  return Icon;
}

export const Ionicons = Object.assign(make(Ion), { glyphMap: Ion.glyphMap });
// Species glyphs (cow, sheep, horse) stay on the MaterialCommunityIcons set — Lucide has no livestock icons.
export const MaterialCommunityIcons = Object.assign(make(Mci), { glyphMap: Mci.glyphMap });
