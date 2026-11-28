import {
  Award, BookOpen, Brain, Briefcase, Calendar, Check, Clock, DollarSign, Flame, Gift, Heart, House, Lightbulb, MapPin,
  MessageCircle, Percent, Phone, Rocket, Shield, Sparkles, Star, Target, ThumbsUp, TrendingDown, TrendingUp, TriangleAlert,
  User, Users, X, Zap, type LucideIcon,
} from "lucide-react";
import type { MotionIcon } from "@montazher/shared";

const ICONS: Record<MotionIcon, LucideIcon> = {
  check: Check, x: X, star: Star, zap: Zap, "trending-up": TrendingUp, "trending-down": TrendingDown, "alert-triangle": TriangleAlert,
  lightbulb: Lightbulb, target: Target, users: Users, user: User, clock: Clock, "dollar-sign": DollarSign, heart: Heart, rocket: Rocket,
  shield: Shield, "book-open": BookOpen, "message-circle": MessageCircle, "thumbs-up": ThumbsUp, gift: Gift, "map-pin": MapPin,
  phone: Phone, calendar: Calendar, percent: Percent, award: Award, flame: Flame, sparkles: Sparkles, brain: Brain, briefcase: Briefcase, home: House,
};

export const Icon: React.FC<{ name: MotionIcon; size: number; color: string; stroke?: number }> = ({ name, size, color, stroke = 2.5 }) => {
  const C = ICONS[name] ?? Star;
  return <C size={size} color={color} strokeWidth={stroke} />;
};
