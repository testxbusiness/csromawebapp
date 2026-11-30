export const athleteKeys = {
  all: ['athlete'] as const,
  profile: (accountId: string, subjectProfileId: string) =>
    [...athleteKeys.all, accountId, subjectProfileId, 'profile'] as const,
  administration: (accountId: string, subjectProfileId: string) =>
    [...athleteKeys.all, accountId, subjectProfileId, 'administration'] as const,
  calendar: (accountId: string, subjectProfileId: string) =>
    [...athleteKeys.all, accountId, subjectProfileId, 'calendar'] as const,
  adventCalendar: (accountId: string, subjectProfileId: string, teamId: string) =>
    [...athleteKeys.all, accountId, subjectProfileId, 'advent-calendar', teamId] as const,
  dashboard: (accountId: string, subjectProfileId: string) =>
    [...athleteKeys.all, accountId, subjectProfileId, 'dashboard'] as const,
  dashboardAlerts: (accountId: string, subjectProfileId: string) =>
    [...athleteKeys.all, accountId, subjectProfileId, 'dashboard-alerts'] as const,
  events: {
    all: (accountId: string, subjectProfileId: string) =>
      [...athleteKeys.all, accountId, subjectProfileId, 'events'] as const,
    detail: (accountId: string, subjectProfileId: string, eventId: string) =>
      [...athleteKeys.events.all(accountId, subjectProfileId), 'detail', eventId] as const,
  },
  championships: {
    all: (accountId: string, subjectProfileId: string) =>
      [...athleteKeys.all, accountId, subjectProfileId, 'championships'] as const,
    catalog: (accountId: string, subjectProfileId: string) =>
      [...athleteKeys.championships.all(accountId, subjectProfileId), 'catalog'] as const,
    group: (accountId: string, subjectProfileId: string, groupId: string) =>
      [...athleteKeys.championships.all(accountId, subjectProfileId), 'group', groupId] as const,
    convocation: (accountId: string, subjectProfileId: string, matchId: string, clubTeamId: string) =>
      [...athleteKeys.championships.all(accountId, subjectProfileId), 'convocation', matchId, clubTeamId] as const,
  },
  teamDetail: (accountId: string, subjectProfileId: string, teamId: string) =>
    [...athleteKeys.all, accountId, subjectProfileId, 'team-detail', teamId] as const,
  messages: {
    all: (accountId: string, subjectProfileId: string) =>
      [...athleteKeys.all, accountId, subjectProfileId, 'messages'] as const,
    list: (accountId: string, subjectProfileId: string) =>
      [...athleteKeys.messages.all(accountId, subjectProfileId), 'list'] as const,
    detail: (accountId: string, subjectProfileId: string, messageId: string) =>
      [...athleteKeys.messages.all(accountId, subjectProfileId), 'detail', messageId] as const,
    unread: (accountId: string, subjectProfileId: string) =>
      [...athleteKeys.messages.all(accountId, subjectProfileId), 'unread'] as const,
  },
}
