import type { CareBridgeState } from '../types/carebridge';

export interface ReadinessBreakdown {
  total: number;
  taskScore: number;
  appointmentScore: number;
  caregiverScore: number;
  reviewAndDoseScore: number;
  completedTasks: number;
  totalTasks: number;
  acknowledgedAppointments: number;
  totalAppointments: number;
  activeEscalationMembers: number;
  pendingReviews: number;
}

export function computeReadinessScore(state: CareBridgeState): ReadinessBreakdown {
  const totalTasks = state.tasks.length;
  const completedTasks = state.tasks.filter((t) => t.completed).length;
  const taskScore = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 35) : 35;

  const totalAppointments = state.appointments.length;
  const acknowledgedAppointments = state.appointments.filter((a) => a.acknowledged).length;
  const appointmentScore =
    totalAppointments > 0 ? Math.round((acknowledgedAppointments / totalAppointments) * 25) : 25;

  const activeEscalationMembers = state.careCircle.filter(
    (m) => m.permissions.viewSchedule && m.permissions.receiveEscalations
  ).length;
  const caregiverScore = activeEscalationMembers >= 2 ? 20 : activeEscalationMembers === 1 ? 14 : 5;

  const pendingReviews = state.reconciliationCases.filter((c) => c.status !== 'clinically_confirmed').length;
  const loggedDoses = state.activeSchedule.filter((m) => m.doseStatus !== 'pending').length;
  const doseRatio =
    state.activeSchedule.length > 0 ? loggedDoses / state.activeSchedule.length : 1;
  const reviewPenalty = Math.min(10, pendingReviews * 5);
  const reviewAndDoseScore = Math.max(0, Math.round(10 - reviewPenalty + doseRatio * 10));

  const total = Math.min(
    100,
    Math.max(0, taskScore + appointmentScore + caregiverScore + reviewAndDoseScore)
  );

  return {
    total,
    taskScore,
    appointmentScore,
    caregiverScore,
    reviewAndDoseScore,
    completedTasks,
    totalTasks,
    acknowledgedAppointments,
    totalAppointments,
    activeEscalationMembers,
    pendingReviews,
  };
}
