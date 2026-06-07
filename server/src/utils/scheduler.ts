import {

  MonthSchedule,

  ShiftCode,

  StaffMember,

  StaffStats,

  TeamCode,

  WorkbookSchedule,

} from '../types/schedule.js';



const TEAMS: TeamCode[] = ['A', 'B', 'C'];

const MAX_NIGHT_PER_MONTH = 6;



function isPreferenceInput(input: ShiftCode): boolean {

  return input === 'W' || input === 'WO' || input === 'WD' || input === 'WE';

}



function getInput(month: MonthSchedule, day: number, name: string): ShiftCode {

  return month.inputs[day]?.[name] ?? '';

}



function isWantedOff(month: MonthSchedule, day: number, name: string): boolean {
  const input = getInput(month, day, name);
  return input === 'W' || input === 'WO';
}

function isAnnualLeaveOff(month: MonthSchedule, day: number, name: string): boolean {
  return getInput(month, day, name) === 'WO';
}

/** W/WO 희망일 수 — 연차(WO) 포함, 해당 인원은 Off 목표가 더 높아짐 */
function countWantedOffDays(month: MonthSchedule, name: string): number {
  let count = 0;
  for (let day = 1; day <= month.daysInMonth; day++) {
    if (isWantedOff(month, day, name)) count++;
  }
  return count;
}

/** 월 Off 목표 = Off Count + W/WO 희망일 (연차는 총 Off가 더 많을 수 있음) */
function getOffTarget(month: MonthSchedule, name: string): number {
  return month.offCount + countWantedOffDays(month, name);
}

function offDeficit(month: MonthSchedule, name: string): number {
  return getOffTarget(month, name) - countShift(month, name, 'Off');
}

/** WO 많을수록 N 목표 감소 (연차·휴무 많으면 N 적어도 됨) */
function getNightTarget(month: MonthSchedule, name: string): number {
  const pool = nurses(month);
  const totalSlots = month.daysInMonth * 2;
  const base = Math.floor(totalSlots / Math.max(pool.length, 1));
  const wo = countWantedOffDays(month, name);
  let target = Math.min(MAX_NIGHT_PER_MONTH, base);
  if (wo >= 5) target -= 2;
  else if (wo >= 3) target -= 1;
  return Math.max(2, target);
}

function nightDeficit(month: MonthSchedule, name: string): number {
  return getNightTarget(month, name) - countShift(month, name, 'N');
}

function nightSurplus(month: MonthSchedule, name: string): number {
  return countShift(month, name, 'N') - getNightTarget(month, name);
}



function isWantedDay(month: MonthSchedule, day: number, name: string): boolean {

  return getInput(month, day, name) === 'WD';

}



function isWantedEvening(month: MonthSchedule, day: number, name: string): boolean {

  return getInput(month, day, name) === 'WE';

}



function getShift(month: MonthSchedule, day: number, name: string): ShiftCode {

  return month.shifts[day]?.[name] ?? '';

}



function setShift(month: MonthSchedule, day: number, name: string, shift: ShiftCode) {

  if (!month.shifts[day]) month.shifts[day] = {};

  month.shifts[day][name] = shift;

}



function nurses(month: MonthSchedule): StaffMember[] {

  return month.members.filter((m) => !m.isHeadNurse);

}



function teamNurses(month: MonthSchedule, team: TeamCode): StaffMember[] {

  return nurses(month).filter((m) => m.team === team);

}



function headNurse(month: MonthSchedule): StaffMember | undefined {

  return month.members.find((m) => m.isHeadNurse);

}



function countShift(month: MonthSchedule, name: string, shift: ShiftCode): number {

  let count = 0;

  for (let d = 1; d <= month.daysInMonth; d++) {

    if (getShift(month, d, name) === shift) count++;

  }

  return count;

}



function countNightOnDay(month: MonthSchedule, day: number): number {
  return nurses(month).filter((m) => getShift(month, day, m.name) === 'N').length;
}

function countShiftOnDay(month: MonthSchedule, day: number, shift: ShiftCode): number {
  return nurses(month).filter((m) => getShift(month, day, m.name) === shift).length;
}

function teamHasShiftOnDay(
  month: MonthSchedule,
  day: number,
  team: TeamCode,
  shift: ShiftCode
): boolean {
  return teamNurses(month, team).some((m) => getShift(month, day, m.name) === shift);
}

function teamHasNightExcluding(
  month: MonthSchedule,
  day: number,
  team: TeamCode,
  excludeNames: string[]
): boolean {
  return teamNurses(month, team).some(
    (m) => !excludeNames.includes(m.name) && getShift(month, day, m.name) === 'N'
  );
}



/** 달력 순서(6월→7월_working→8월_working→9월…) */

function getOrderedMonths(data: WorkbookSchedule): MonthSchedule[] {

  return [...data.referenceMonths, ...data.workingMonths].sort((a, b) => {

    if (a.month !== b.month) return a.month - b.month;

    const aW = /working/i.test(a.sheetName);

    const bW = /working/i.test(b.sheetName);

    if (aW !== bW) return aW ? 1 : -1;

    return 0;

  });

}



function buildHistoricalNightCounts(data: WorkbookSchedule): Record<string, number> {

  const counts: Record<string, number> = {};

  for (const member of data.members) counts[member.name] = 0;



  const firstWorkingMonth = Math.min(...data.workingMonths.map((m) => m.month), 13);



  for (const month of data.referenceMonths) {

    if (month.month >= firstWorkingMonth) continue;

    for (const member of nurses(month)) {

      counts[member.name] = (counts[member.name] ?? 0) + countShift(month, member.name, 'N');

    }

  }

  return counts;

}



/** 직전 달력 월 시트 (7월 편성 시 6월 참고 시트 우선) */
function getPreviousMonthSchedule(
  data: WorkbookSchedule,
  current: MonthSchedule
): MonthSchedule | null {
  const prevMonth = current.month === 1 ? 12 : current.month - 1;
  const candidates = getOrderedMonths(data).filter((m) => m.month === prevMonth);
  if (candidates.length === 0) return null;
  const reference = candidates.find((m) => !/working/i.test(m.sheetName));
  return reference ?? candidates[candidates.length - 1]!;
}

function prevShift(
  data: WorkbookSchedule,
  current: MonthSchedule,
  day: number,
  name: string
): ShiftCode {
  if (day > 1) return getShift(current, day - 1, name);
  const prev = getPreviousMonthSchedule(data, current);
  if (!prev) return '';
  return getShift(prev, prev.daysInMonth, name);
}

function prevPrevShift(
  data: WorkbookSchedule,
  current: MonthSchedule,
  day: number,
  name: string
): ShiftCode {
  if (day > 2) return getShift(current, day - 2, name);
  if (day === 2) return prevShift(data, current, 1, name);
  const prev = getPreviousMonthSchedule(data, current);
  if (!prev) return '';
  const last = prev.daysInMonth;
  if (last <= 1) return last === 1 ? getShift(prev, 1, name) : '';
  return getShift(prev, last - 1, name);
}



function violatesTransition(prev: ShiftCode, current: ShiftCode): boolean {

  if (!prev || !current) return false;

  if (prev === 'E' && current === 'D') return true;

  if (prev === 'N' && current === 'D') return true;

  return false;

}



function violatesNOffD(

  data: WorkbookSchedule,

  month: MonthSchedule,

  day: number,

  name: string,

  candidate: ShiftCode

): boolean {

  if (candidate !== 'D') return false;

  const d1 = prevShift(data, month, day, name);

  const d2 = prevPrevShift(data, month, day, name);

  return d2 === 'N' && d1 === 'Off';

}



/** 전날·그전날 모두 N이면 오늘은 반드시 Off (N 2일 블록 직후 휴무) */

function mustRestAfterDoubleNight(

  data: WorkbookSchedule,

  month: MonthSchedule,

  day: number,

  name: string

): boolean {

  const yesterday = prevShift(data, month, day, name);

  const dayBefore = prevPrevShift(data, month, day, name);

  return yesterday === 'N' && dayBefore === 'N';

}



/** 전날 N이고 그전날 N이 아니면 오늘도 N (2일 연속 블록) */

function mustContinueNight(

  data: WorkbookSchedule,

  month: MonthSchedule,

  day: number,

  name: string

): boolean {

  if (mustRestAfterDoubleNight(data, month, day, name)) return false;

  const yesterday = prevShift(data, month, day, name);

  if (yesterday !== 'N') return false;

  const dayBefore = prevPrevShift(data, month, day, name);

  return dayBefore !== 'N';

}



function mustContinueEvening(

  data: WorkbookSchedule,

  month: MonthSchedule,

  day: number,

  name: string

): boolean {

  const yesterday = prevShift(data, month, day, name);

  if (yesterday !== 'E') return false;

  const dayBefore = prevPrevShift(data, month, day, name);

  if (dayBefore === 'E') {

    const dayBefore3 = day > 3 ? getShift(month, day - 3, name) : '';

    if (dayBefore3 === 'E') return false;

    return true;

  }

  return true;

}



function canAssign(

  data: WorkbookSchedule,

  month: MonthSchedule,

  day: number,

  member: StaffMember,

  shift: ShiftCode,

  nightCounts: Record<string, number>,

  allowNightContinuation = false

): boolean {

  if (member.isHeadNurse) return shift === 'M' || shift === 'Off';

  if (!['D', 'E', 'N', 'Off'].includes(shift)) return false;



  const prev = prevShift(data, month, day, member.name);

  const continuingNight = mustContinueNight(data, month, day, member.name);

  const restAfterDoubleNight = mustRestAfterDoubleNight(data, month, day, member.name);



  if (restAfterDoubleNight) return shift === 'Off';



  if (shift === 'N' && continuingNight) {
    const countInMonth =
      countShift(month, member.name, 'N') + (getShift(month, day, member.name) === 'N' ? 0 : 1);
    return countInMonth <= MAX_NIGHT_PER_MONTH;
  }



  if (violatesTransition(prev, shift)) return false;

  if (violatesNOffD(data, month, day, member.name, shift)) return false;



  if (shift === 'N') {

    const countInMonth =

      countShift(month, member.name, 'N') + (getShift(month, day, member.name) === 'N' ? 0 : 1);

    if (countInMonth > MAX_NIGHT_PER_MONTH) return false;

    if (prev === 'N' && !allowNightContinuation && !continuingNight) return false;

  }



  if (shift === 'D' || shift === 'E') {

    if (continuingNight) return false;

    if (mustContinueEvening(data, month, day, member.name) && shift !== 'E') return false;

  }



  if (shift === 'Off' && continuingNight) return false;

  if (shift === 'Off' && mustContinueEvening(data, month, day, member.name)) return false;



  return true;

}



function pickCandidate(

  data: WorkbookSchedule,

  month: MonthSchedule,

  day: number,

  shift: ShiftCode,

  team: TeamCode,

  nightCounts: Record<string, number>

): StaffMember | null {

  const pool = teamNurses(month, team).filter((m) => {

    if (getShift(month, day, m.name)) return false;

    return canAssign(data, month, day, m, shift, nightCounts);

  });



  if (pool.length === 0) return null;



  pool.sort((a, b) => {

    if (isWantedOff(month, day, a.name) && shift === 'Off') return -1;

    if (isWantedOff(month, day, b.name) && shift === 'Off') return 1;

    if (isWantedDay(month, day, a.name) && shift === 'D') return -1;

    if (isWantedDay(month, day, b.name) && shift === 'D') return 1;

    if (isWantedEvening(month, day, a.name) && shift === 'E') return -1;

    if (isWantedEvening(month, day, b.name) && shift === 'E') return 1;

    if (isWantedOff(month, day, a.name) && shift !== 'Off') return 1;

    if (isWantedOff(month, day, b.name) && shift !== 'Off') return -1;

    if (isWantedDay(month, day, a.name) && shift !== 'D') return 1;

    if (isWantedDay(month, day, b.name) && shift !== 'D') return -1;

    if (isWantedEvening(month, day, a.name) && shift !== 'E') return 1;

    if (isWantedEvening(month, day, b.name) && shift !== 'E') return -1;

    if (shift === 'N') {
      const aDef = nightDeficit(month, a.name);
      const bDef = nightDeficit(month, b.name);
      if (bDef !== aDef) return bDef - aDef;
      return countShift(month, a.name, 'N') - countShift(month, b.name, 'N');
    }

    if (shift === 'Off') {
      const aDef = offDeficit(month, a.name);
      const bDef = offDeficit(month, b.name);
      if (bDef !== aDef) return bDef - aDef;
      return countShift(month, a.name, 'Off') - countShift(month, b.name, 'Off');
    }

    if (shift === 'D' || shift === 'E') {
      const aN = countShift(month, a.name, 'N');
      const bN = countShift(month, b.name, 'N');
      if (bN !== aN) return bN - aN;
      return countShift(month, b.name, 'Off') - countShift(month, a.name, 'Off');
    }

    return countShift(month, a.name, shift) - countShift(month, b.name, shift);

  });



  return pool[0] ?? null;

}



function assignHeadNurse(month: MonthSchedule, day: number) {

  const hn = headNurse(month);

  if (!hn || getShift(month, day, hn.name)) return;



  if (isWantedOff(month, day, hn.name)) {

    setShift(month, day, hn.name, 'Off');

    return;

  }



  const date = new Date(month.year, month.month - 1, day);

  const dow = date.getDay();

  setShift(month, day, hn.name, dow === 0 || dow === 6 ? 'Off' : 'M');

}



/** N 2일 블록 직후(전월 말 N,N 포함) 반드시 Off */

function applyNightBlockRestForDay(data: WorkbookSchedule, month: MonthSchedule, day: number) {

  for (const member of nurses(month)) {

    if (getShift(month, day, member.name)) continue;

    if (mustRestAfterDoubleNight(data, month, day, member.name)) {

      setShift(month, day, member.name, 'Off');

    }

  }

}



function applyNightContinuationsForDay(
  data: WorkbookSchedule,
  month: MonthSchedule,
  day: number,
  nightCounts: Record<string, number>
) {
  for (const member of nurses(month)) {
    if (getShift(month, day, member.name)) continue;
    if (
      mustContinueNight(data, month, day, member.name) &&
      canAssign(data, month, day, member, 'N', nightCounts, true)
    ) {
      setShift(month, day, member.name, 'N');
    }
  }
}



function applyWantedPreferencesForDay(
  data: WorkbookSchedule,
  month: MonthSchedule,
  day: number,
  nightCounts: Record<string, number>
) {
  for (const member of month.members) {
    if (getShift(month, day, member.name)) continue;

    if (!member.isHeadNurse) {
      if (mustRestAfterDoubleNight(data, month, day, member.name)) continue;
      if (mustContinueNight(data, month, day, member.name)) continue;
    }

    if (member.isHeadNurse) {
      if (isWantedOff(month, day, member.name)) {
        setShift(month, day, member.name, 'Off');
      }
      continue;
    }

    if (
      isWantedDay(month, day, member.name) &&
      !teamHasShiftOnDay(month, day, member.team, 'D') &&
      canAssign(data, month, day, member, 'D', nightCounts)
    ) {
      setShift(month, day, member.name, 'D');
      continue;
    }

    if (
      isWantedEvening(month, day, member.name) &&
      !teamHasShiftOnDay(month, day, member.team, 'E') &&
      canAssign(data, month, day, member, 'E', nightCounts)
    ) {
      setShift(month, day, member.name, 'E');
      continue;
    }

    if (isAnnualLeaveOff(month, day, member.name)) {
      if (!mustContinueNight(data, month, day, member.name)) {
        setShift(month, day, member.name, 'Off');
      }
      continue;
    }

    if (isWantedOff(month, day, member.name) && canAssign(data, month, day, member, 'Off', nightCounts)) {
      setShift(month, day, member.name, 'Off');
    }
  }
}



function assignEveningForDay(

  data: WorkbookSchedule,

  month: MonthSchedule,

  day: number,

  nightCounts: Record<string, number>

) {

  for (const member of nurses(month)) {

    if (getShift(month, day, member.name)) continue;

    if (
      mustContinueEvening(data, month, day, member.name) &&
      !teamHasShiftOnDay(month, day, member.team, 'E')
    ) {
      setShift(month, day, member.name, 'E');
    }

  }



  for (const team of TEAMS) {

    const teamHasE = teamNurses(month, team).some((m) => getShift(month, day, m.name) === 'E');

    if (teamHasE) continue;

    const c = pickCandidate(data, month, day, 'E', team, nightCounts);

    if (c) setShift(month, day, c.name, 'E');

  }

}



function assignNightForDay(

  data: WorkbookSchedule,

  month: MonthSchedule,

  day: number,

  nightCounts: Record<string, number>

) {

  let nightCount = countNightOnDay(month, day);



  const teamsByNightLoad = [...TEAMS].sort((a, b) => {

    const aMin = Math.min(...teamNurses(month, a).map((m) => countShift(month, m.name, 'N')));

    const bMin = Math.min(...teamNurses(month, b).map((m) => countShift(month, m.name, 'N')));

    return aMin - bMin;

  });



  for (const team of teamsByNightLoad) {

    if (nightCount >= 2) break;

    const teamHasN = teamNurses(month, team).some((m) => getShift(month, day, m.name) === 'N');

    if (teamHasN) continue;



    const c = pickCandidate(data, month, day, 'N', team, nightCounts);

    if (c) {

      setShift(month, day, c.name, 'N');

      if (

        day < month.daysInMonth &&

        !getShift(month, day + 1, c.name) &&

        canAssign(data, month, day + 1, c, 'N', nightCounts, true)

      ) {

        setShift(month, day + 1, c.name, 'N');

      }

      nightCount++;

    }

  }



  if (nightCount < 2) {

    const pool = nurses(month)

      .filter((m) => !getShift(month, day, m.name) && canAssign(data, month, day, m, 'N', nightCounts))

      .sort((a, b) => {
        const aDef = nightDeficit(month, a.name);
        const bDef = nightDeficit(month, b.name);
        if (bDef !== aDef) return bDef - aDef;
        return countShift(month, a.name, 'N') - countShift(month, b.name, 'N');
      });



    for (const c of pool) {

      if (nightCount >= 2) break;

      const teamAlready = nurses(month).some(

        (m) => getShift(month, day, m.name) === 'N' && m.team === c.team

      );

      if (teamAlready) continue;

      setShift(month, day, c.name, 'N');

      if (

        day < month.daysInMonth &&

        !getShift(month, day + 1, c.name) &&

        canAssign(data, month, day + 1, c, 'N', nightCounts, true)

      ) {

        setShift(month, day + 1, c.name, 'N');

      }

      nightCount++;

    }

  }

}



function assignCoverageForDay(

  data: WorkbookSchedule,

  month: MonthSchedule,

  day: number,

  nightCounts: Record<string, number>

) {

  for (const team of TEAMS) {
    if (teamHasShiftOnDay(month, day, team, 'D')) continue;
    const c = pickCandidate(data, month, day, 'D', team, nightCounts);
    if (c) setShift(month, day, c.name, 'D');
  }

  assignEveningForDay(data, month, day, nightCounts);

  assignNightForDay(data, month, day, nightCounts);

}



function fillEmptyForDay(
  data: WorkbookSchedule,
  month: MonthSchedule,
  day: number,
  nightCounts: Record<string, number>
) {
  for (const member of month.members) {
    if (getShift(month, day, member.name)) continue;

    if (member.isHeadNurse) {
      assignHeadNurse(month, day);
      continue;
    }

    if (mustRestAfterDoubleNight(data, month, day, member.name)) {
      setShift(month, day, member.name, 'Off');
      continue;
    }
    if (
      mustContinueNight(data, month, day, member.name) &&
      canAssign(data, month, day, member, 'N', nightCounts, true)
    ) {
      setShift(month, day, member.name, 'N');
      continue;
    }

    if (canAssign(data, month, day, member, 'Off', nightCounts)) {
      setShift(month, day, member.name, 'Off');
    }
  }
}

const DAILY_TARGETS: Record<'D' | 'E' | 'N', number> = { D: 3, E: 3, N: 2 };

function demoteExcessShift(
  month: MonthSchedule,
  day: number,
  shift: 'D' | 'E' | 'N',
  data: WorkbookSchedule,
  nightCounts: Record<string, number>
): boolean {
  const assigned = nurses(month).filter((m) => getShift(month, day, m.name) === shift);
  if (assigned.length <= DAILY_TARGETS[shift]) return false;

  const byTeam = new Map<TeamCode, StaffMember[]>();
  for (const m of assigned) {
    const list = byTeam.get(m.team) ?? [];
    list.push(m);
    byTeam.set(m.team, list);
  }

  for (const [, teamMembers] of byTeam) {
    if (teamMembers.length <= 1) continue;
    const victim =
      teamMembers.find((m) => !isWantedDay(month, day, m.name) && shift === 'D') ??
      teamMembers.find((m) => !isWantedEvening(month, day, m.name) && shift === 'E') ??
      teamMembers[teamMembers.length - 1]!;
    setShift(month, day, victim.name, 'Off');
    return true;
  }

  const victim =
    assigned.find((m) => !isWantedDay(month, day, m.name) && shift === 'D') ??
    assigned.find((m) => !isWantedEvening(month, day, m.name) && shift === 'E') ??
    assigned[assigned.length - 1];
  if (!victim) return false;
  if (
    mustContinueNight(data, month, day, victim.name) &&
    shift === 'N' &&
    countShiftOnDay(month, day, 'N') <= DAILY_TARGETS.N + 1
  ) {
    return false;
  }
  setShift(month, day, victim.name, 'Off');
  return true;
}

function enforceDailyCoverageForDay(
  data: WorkbookSchedule,
  month: MonthSchedule,
  day: number,
  nightCounts: Record<string, number>
) {
  for (const shift of ['D', 'E', 'N'] as const) {
    let guard = 0;
    while (countShiftOnDay(month, day, shift) > DAILY_TARGETS[shift] && guard < 6) {
      guard++;
      if (!demoteExcessShift(month, day, shift, data, nightCounts)) break;
    }
  }

  for (const team of TEAMS) {
    if (!teamHasShiftOnDay(month, day, team, 'D') && countShiftOnDay(month, day, 'D') < DAILY_TARGETS.D) {
      const c = pickCandidate(data, month, day, 'D', team, nightCounts);
      if (c) setShift(month, day, c.name, 'D');
    }
    if (!teamHasShiftOnDay(month, day, team, 'E') && countShiftOnDay(month, day, 'E') < DAILY_TARGETS.E) {
      const c = pickCandidate(data, month, day, 'E', team, nightCounts);
      if (c) setShift(month, day, c.name, 'E');
    }
  }

  if (countShiftOnDay(month, day, 'N') < DAILY_TARGETS.N) {
    assignNightForDay(data, month, day, nightCounts);
  }

  while (countShiftOnDay(month, day, 'N') < DAILY_TARGETS.N) {
    const teamsWithoutN = TEAMS.filter((t) => !teamHasShiftOnDay(month, day, t, 'N'));
    let swapped = false;
    for (const team of teamsWithoutN) {
      const dMember = teamNurses(month, team)
        .filter(
          (m) =>
            getShift(month, day, m.name) === 'D' &&
            !isWantedDay(month, day, m.name) &&
            countShift(month, m.name, 'N') < MAX_NIGHT_PER_MONTH &&
            !mustRestAfterDoubleNight(data, month, day, m.name)
        )
        .sort((a, b) => nightDeficit(month, b.name) - nightDeficit(month, a.name))[0];
      if (dMember) {
        setShift(month, day, dMember.name, 'N');
        swapped = true;
        break;
      }
    }
    if (!swapped) break;
  }

  let dGuard = 0;
  while (countShiftOnDay(month, day, 'D') < DAILY_TARGETS.D && dGuard < 6) {
    dGuard++;
    let added = false;
    for (const team of TEAMS) {
      if (teamHasShiftOnDay(month, day, team, 'D')) continue;
      const c = pickCandidate(data, month, day, 'D', team, nightCounts);
      if (c) {
        setShift(month, day, c.name, 'D');
        added = true;
      }
    }
    if (!added) {
      for (const team of TEAMS) {
        if (teamHasShiftOnDay(month, day, team, 'D')) continue;
        const offMember = teamNurses(month, team).find(
          (m) =>
            getShift(month, day, m.name) === 'Off' &&
            !isWantedOff(month, day, m.name) &&
            !mustContinueNight(data, month, day, m.name)
        );
        if (offMember) {
          setShift(month, day, offMember.name, 'D');
          added = true;
          break;
        }
      }
    }
    if (!added) break;
  }

  let nGuard = 0;
  while (countShiftOnDay(month, day, 'N') < DAILY_TARGETS.N && nGuard < 4) {
    nGuard++;
    const pool = nurses(month)
      .filter((m) => {
        if (getShift(month, day, m.name)) return false;
        if (teamHasShiftOnDay(month, day, m.team, 'N')) return false;
        if (mustRestAfterDoubleNight(data, month, day, m.name)) return false;
        return canAssign(data, month, day, m, 'N', nightCounts, true);
      })
      .sort((a, b) => countShift(month, a.name, 'N') - countShift(month, b.name, 'N'));
    if (pool[0]) {
      setShift(month, day, pool[0]!.name, 'N');
      continue;
    }

    const relaxed = nurses(month)
      .filter((m) => {
        if (getShift(month, day, m.name)) return false;
        if (teamHasShiftOnDay(month, day, m.team, 'N')) return false;
        if (mustRestAfterDoubleNight(data, month, day, m.name)) return false;
        if (countShift(month, m.name, 'N') >= MAX_NIGHT_PER_MONTH) return false;
        return true;
      })
      .sort((a, b) => countShift(month, a.name, 'N') - countShift(month, b.name, 'N'));
    if (!relaxed[0]) break;
    setShift(month, day, relaxed[0]!.name, 'N');
  }
}



function canSwapWorkToOff(
  data: WorkbookSchedule,
  month: MonthSchedule,
  day: number,
  member: StaffMember,
  nightCounts: Record<string, number>
): boolean {
  const current = getShift(month, day, member.name);
  if (current !== 'D' && current !== 'E') return false;
  if (!canAssign(data, month, day, member, 'Off', nightCounts)) return false;
  if (current === 'D' && countShiftOnDay(month, day, 'D') <= DAILY_TARGETS.D) return false;
  if (current === 'E' && countShiftOnDay(month, day, 'E') <= DAILY_TARGETS.E) return false;
  if (current === 'D' && teamHasShiftOnDay(month, day, member.team, 'D')) {
    const teamD = teamNurses(month, member.team).filter(
      (m) => getShift(month, day, m.name) === 'D'
    ).length;
    if (teamD <= 1) return false;
  }
  if (current === 'E' && teamHasShiftOnDay(month, day, member.team, 'E')) {
    const teamE = teamNurses(month, member.team).filter(
      (m) => getShift(month, day, m.name) === 'E'
    ).length;
    if (teamE <= 1) return false;
  }
  return true;
}

function trySwapOffWithWorker(
  data: WorkbookSchedule,
  month: MonthSchedule,
  day: number,
  giver: StaffMember,
  receiver: StaffMember,
  nightCounts: Record<string, number>
): boolean {
  if (getShift(month, day, giver.name) !== 'Off') return false;
  if (isWantedOff(month, day, giver.name)) return false;
  if (mustRestAfterDoubleNight(data, month, day, giver.name)) return false;

  const receiverShift = getShift(month, day, receiver.name);
  if (receiverShift !== 'D' && receiverShift !== 'E') return false;
  if (isWantedDay(month, day, receiver.name) || isWantedEvening(month, day, receiver.name)) {
    return false;
  }

  if (!canAssign(data, month, day, receiver, 'Off', nightCounts)) return false;
  if (!canAssign(data, month, day, giver, receiverShift, nightCounts)) return false;

  if (receiverShift === 'D') {
    if (teamHasShiftOnDay(month, day, giver.team, 'D')) return false;
    if (countShiftOnDay(month, day, 'D') >= DAILY_TARGETS.D) return false;
  }
  if (receiverShift === 'E') {
    if (teamHasShiftOnDay(month, day, giver.team, 'E')) return false;
    if (countShiftOnDay(month, day, 'E') >= DAILY_TARGETS.E) return false;
  }

  setShift(month, day, receiver.name, 'Off');
  setShift(month, day, giver.name, receiverShift);
  return true;
}

function tryOffSwapBetweenMembers(
  data: WorkbookSchedule,
  month: MonthSchedule,
  nightCounts: Record<string, number>
): boolean {
  const pool = nurses(month);
  const base = month.offCount;

  const over = [...pool]
    .filter((m) => countShift(month, m.name, 'Off') > Math.max(getOffTarget(month, m.name), base))
    .sort((a, b) => countShift(month, b.name, 'Off') - countShift(month, a.name, 'Off'));

  const under = [...pool]
    .filter((m) => countShift(month, m.name, 'Off') < base)
    .sort((a, b) => countShift(month, a.name, 'Off') - countShift(month, b.name, 'Off'));

  for (const receiver of under) {
    for (const giver of over) {
      if (giver.name === receiver.name) continue;
      for (let day = 1; day <= month.daysInMonth; day++) {
        if (trySwapOffWithWorker(data, month, day, giver, receiver, nightCounts)) {
          return true;
        }
      }
    }
  }
  return false;
}

function tryAssignOneOff(
  data: WorkbookSchedule,
  month: MonthSchedule,
  member: StaffMember,
  nightCounts: Record<string, number>
): boolean {
  for (let day = 1; day <= month.daysInMonth; day++) {
    if (getShift(month, day, member.name)) continue;
    if (!canAssign(data, month, day, member, 'Off', nightCounts)) continue;
    setShift(month, day, member.name, 'Off');
    return true;
  }
  for (let day = 1; day <= month.daysInMonth; day++) {
    if (!canSwapWorkToOff(data, month, day, member, nightCounts)) continue;
    setShift(month, day, member.name, 'Off');
    return true;
  }
  return false;
}

/** Off Count(+W/WO) 목표까지 라운드로빈으로 균등 배분 */
function fillRemainingOffQuota(
  data: WorkbookSchedule,
  month: MonthSchedule,
  nightCounts: Record<string, number>
) {
  const pool = nurses(month);
  let rounds = 0;
  const maxRounds = month.daysInMonth * pool.length;

  while (rounds < maxRounds) {
    rounds++;
    const needy = [...pool]
      .filter((m) => offDeficit(month, m.name) > 0)
      .sort((a, b) => {
        const d = offDeficit(month, b.name) - offDeficit(month, a.name);
        if (d !== 0) return d;
        return countShift(month, a.name, 'Off') - countShift(month, b.name, 'Off');
      });

    if (needy.length === 0) break;

    let progress = false;
    for (const member of needy) {
      if (offDeficit(month, member.name) <= 0) continue;
      if (tryAssignOneOff(data, month, member, nightCounts)) {
        progress = true;
        break;
      }
    }
    if (!progress) break;
  }
}

/** 희망/연차 Off가 아닌 날 중 과다 Off를 D로 전환 (다른 팀원 Off 균등화) */
function trimExcessOff(
  data: WorkbookSchedule,
  month: MonthSchedule,
  nightCounts: Record<string, number>
) {
  const pool = nurses(month);
  const offCounts = pool.map((m) => countShift(month, m.name, 'Off'));
  const median = [...offCounts].sort((a, b) => a - b)[Math.floor(offCounts.length / 2)] ?? month.offCount;

  const sorted = [...pool].sort(
    (a, b) => countShift(month, b.name, 'Off') - countShift(month, a.name, 'Off')
  );

  for (const member of sorted) {
    const maxAllowed = Math.max(getOffTarget(month, member.name), median + 1, month.offCount);
    while (countShift(month, member.name, 'Off') > maxAllowed) {
      let trimmed = false;
      for (let day = 1; day <= month.daysInMonth; day++) {
        if (getShift(month, day, member.name) !== 'Off') continue;
        if (isWantedOff(month, day, member.name)) continue;
        if (mustRestAfterDoubleNight(data, month, day, member.name)) continue;
        if (countShiftOnDay(month, day, 'D') >= DAILY_TARGETS.D) continue;
        if (teamHasShiftOnDay(month, day, member.team, 'D')) continue;
        if (!canAssign(data, month, day, member, 'D', nightCounts)) continue;
        setShift(month, day, member.name, 'D');
        trimmed = true;
        break;
      }
      if (!trimmed) break;
    }
  }
}

/** 기본 Off Count 미달 인원에게 추가 Off 배분 (3-3-2 유지 가능한 범위) */
function balanceOffFairness(
  data: WorkbookSchedule,
  month: MonthSchedule,
  nightCounts: Record<string, number>
) {
  const pool = nurses(month);
  const baseTarget = month.offCount;

  trimExcessOff(data, month, nightCounts);

  for (let attempt = 0; attempt < month.daysInMonth * pool.length * 2; attempt++) {
    const offCounts = pool.map((m) => countShift(month, m.name, 'Off'));
    const minOff = Math.min(...offCounts);
    const maxOff = Math.max(...offCounts);

    const under = [...pool]
      .filter((m) => countShift(month, m.name, 'Off') < baseTarget)
      .sort(
        (a, b) => countShift(month, a.name, 'Off') - countShift(month, b.name, 'Off')
      );

    if (under.length === 0 && maxOff - minOff <= 2) break;
    if (under.length === 0 && attempt > pool.length) break;

    const target = under[0] ?? pool.find((m) => countShift(month, m.name, 'Off') === minOff);
    if (!target) break;

    if (maxOff - minOff <= 1 && countShift(month, target.name, 'Off') >= baseTarget - 1) break;

    if (tryAssignOneOff(data, month, target, nightCounts)) continue;

    if (tryOffSwapBetweenMembers(data, month, nightCounts)) continue;

    if (under.length === 0) break;
  }

  trimExcessOff(data, month, nightCounts);
}



function fillAllRemainingEmpty(

  data: WorkbookSchedule,

  month: MonthSchedule,

  nightCounts: Record<string, number>

) {

  for (let day = 1; day <= month.daysInMonth; day++) {
    const sorted = [...month.members].sort((a, b) => {
      if (a.isHeadNurse !== b.isHeadNurse) return a.isHeadNurse ? 1 : -1;
      return countShift(month, a.name, 'Off') - countShift(month, b.name, 'Off');
    });

    for (const member of sorted) {
      if (getShift(month, day, member.name)) continue;

      if (member.isHeadNurse) {
        setShift(month, day, member.name, 'Off');
        continue;
      }

      if (mustRestAfterDoubleNight(data, month, day, member.name)) {
        setShift(month, day, member.name, 'Off');
      } else if (
        mustContinueNight(data, month, day, member.name) &&
        canAssign(data, month, day, member, 'N', nightCounts, true)
      ) {
        setShift(month, day, member.name, 'N');
      } else {
        setShift(month, day, member.name, 'Off');
      }
    }
  }
}



/** N이 한 번도 없는 팀원에게 2일 N 블록 배정 시도 (월 최대 6회, 팀별 1명) */

function enforceMaxNightPerMonth(
  data: WorkbookSchedule,
  month: MonthSchedule,
  nightCounts: Record<string, number>
) {
  for (const member of nurses(month)) {
    while (countShift(month, member.name, 'N') > MAX_NIGHT_PER_MONTH) {
      let removed = false;
      for (let day = month.daysInMonth; day >= 1; day--) {
        if (getShift(month, day, member.name) !== 'N') continue;
        const next =
          day < month.daysInMonth ? getShift(month, day + 1, member.name) : '';
        if (next === 'N') continue;
        if (day === 1 && mustContinueNight(data, month, day, member.name)) continue;
        setShift(month, day, member.name, 'Off');
        removed = true;
        break;
      }
      if (!removed) break;
    }
  }
}

function canAssignNightRelaxed(
  data: WorkbookSchedule,
  month: MonthSchedule,
  day: number,
  member: StaffMember
): boolean {
  if (countShift(month, member.name, 'N') >= MAX_NIGHT_PER_MONTH) return false;
  if (mustRestAfterDoubleNight(data, month, day, member.name)) return false;

  const continuingNight = mustContinueNight(data, month, day, member.name);
  if (continuingNight) {
    return countShift(month, member.name, 'N') < MAX_NIGHT_PER_MONTH;
  }

  const prev = prevShift(data, month, day, member.name);
  if (prev === 'N') return false;
  if (violatesTransition(prev, 'N')) return false;
  return true;
}

function canRemoveNightFromDay(
  data: WorkbookSchedule,
  month: MonthSchedule,
  day: number,
  member: StaffMember
): boolean {
  if (getShift(month, day, member.name) !== 'N') return false;
  if (isWantedOff(month, day, member.name)) return false;
  const next = day < month.daysInMonth ? getShift(month, day + 1, member.name) : '';
  if (next === 'N') return false;
  if (day === 1 && mustContinueNight(data, month, day, member.name)) return false;
  return true;
}

function tryAssignSingleNight(
  data: WorkbookSchedule,
  month: MonthSchedule,
  member: StaffMember,
  nightCounts: Record<string, number>
): boolean {
  for (let day = 1; day <= month.daysInMonth; day++) {
    if (getShift(month, day, member.name)) continue;
    if (mustRestAfterDoubleNight(data, month, day, member.name)) continue;
    if (countNightOnDay(month, day) >= DAILY_TARGETS.N) continue;
    if (teamHasShiftOnDay(month, day, member.team, 'N')) continue;
    if (!canAssignNightRelaxed(data, month, day, member)) continue;
    setShift(month, day, member.name, 'N');
    return true;
  }
  return false;
}

function tryConvertShiftToNight(
  data: WorkbookSchedule,
  month: MonthSchedule,
  member: StaffMember
): boolean {
  for (let day = 1; day <= month.daysInMonth; day++) {
    const shift = getShift(month, day, member.name);
    if (shift !== 'Off' && shift !== 'D' && shift !== 'E') continue;
    if (isWantedOff(month, day, member.name)) continue;
    if (isWantedDay(month, day, member.name) || isWantedEvening(month, day, member.name)) {
      continue;
    }
    if (mustRestAfterDoubleNight(data, month, day, member.name)) continue;
    if (countNightOnDay(month, day) >= DAILY_TARGETS.N) continue;
    if (teamHasShiftOnDay(month, day, member.team, 'N')) continue;
    if (!canAssignNightRelaxed(data, month, day, member)) continue;
    if (shift === 'D' && countShiftOnDay(month, day, 'D') <= DAILY_TARGETS.D) continue;
    if (shift === 'E' && countShiftOnDay(month, day, 'E') <= DAILY_TARGETS.E) continue;
    setShift(month, day, member.name, 'N');
    return true;
  }
  return false;
}

function trySwapNightToNeedy(
  data: WorkbookSchedule,
  month: MonthSchedule,
  giver: StaffMember,
  receiver: StaffMember,
  nightCounts: Record<string, number>
): boolean {
  for (let day = 1; day <= month.daysInMonth; day++) {
    if (getShift(month, day, giver.name) !== 'N') continue;
    if (!canRemoveNightFromDay(data, month, day, giver)) continue;
    const receiverShift = getShift(month, day, receiver.name);
    if (receiverShift !== 'Off' && receiverShift !== 'D' && receiverShift !== 'E') continue;
    if (isWantedOff(month, day, receiver.name)) continue;
    if (isWantedDay(month, day, receiver.name) || isWantedEvening(month, day, receiver.name)) {
      continue;
    }
    if (teamHasNightExcluding(month, day, receiver.team, [giver.name, receiver.name])) continue;
    if (!canAssignNightRelaxed(data, month, day, receiver)) continue;

    if (receiverShift === 'D' && countShiftOnDay(month, day, 'D') <= DAILY_TARGETS.D) continue;
    if (receiverShift === 'E' && countShiftOnDay(month, day, 'E') <= DAILY_TARGETS.E) continue;

    setShift(month, day, receiver.name, 'N');
    setShift(month, day, giver.name, 'Off');
    return true;
  }
  return false;
}

function trimExcessNight(
  data: WorkbookSchedule,
  month: MonthSchedule,
  nightCounts: Record<string, number>
) {
  const pool = nurses(month);
  if (pool.some((m) => nightDeficit(month, m.name) > 0)) return;

  const sorted = [...pool].sort(
    (a, b) => countShift(month, b.name, 'N') - countShift(month, a.name, 'N')
  );

  for (const member of sorted) {
    while (nightSurplus(month, member.name) > 1) {
      let trimmed = false;
      for (let day = month.daysInMonth; day >= 1; day--) {
        if (!canRemoveNightFromDay(data, month, day, member)) continue;
        if (!canAssign(data, month, day, member, 'Off', nightCounts)) continue;
        setShift(month, day, member.name, 'Off');
        trimmed = true;
        break;
      }
      if (!trimmed) break;
    }
  }
}

/** N 균등 배분 — WO 많은 인원은 목표 낮춤, 라운드로빈·스왑으로 조정 */
function balanceNightFairness(
  data: WorkbookSchedule,
  month: MonthSchedule,
  nightCounts: Record<string, number>
) {
  const pool = nurses(month);
  if (pool.length === 0) return;

  const maxRounds = month.daysInMonth * pool.length * 2;
  for (let round = 0; round < maxRounds; round++) {
    const needy = [...pool]
      .filter((m) => nightDeficit(month, m.name) > 0)
      .sort((a, b) => {
        const d = nightDeficit(month, b.name) - nightDeficit(month, a.name);
        if (d !== 0) return d;
        return countShift(month, a.name, 'N') - countShift(month, b.name, 'N');
      });

    if (needy.length === 0) break;

    const counts = pool.map((m) => countShift(month, m.name, 'N'));
    const spread = Math.max(...counts) - Math.min(...counts);
    if (spread <= 1) break;

    let progress = false;
    const donors = [...pool]
      .filter((m) => nightSurplus(month, m.name) > 0)
      .sort((a, b) => nightSurplus(month, b.name) - nightSurplus(month, a.name));

    for (const target of needy) {
      if (tryAssignNightBlock(data, month, target, nightCounts)) {
        progress = true;
        break;
      }
      if (tryConvertShiftToNight(data, month, target)) {
        progress = true;
        break;
      }
      if (tryAssignSingleNight(data, month, target, nightCounts)) {
        progress = true;
        break;
      }
      for (const giver of donors) {
        if (giver.name === target.name) continue;
        if (trySwapNightToNeedy(data, month, giver, target, nightCounts)) {
          progress = true;
          break;
        }
      }
      if (progress) break;
    }

    if (!progress) break;
  }

  trimExcessNight(data, month, nightCounts);
}

/** N 최소·최대 간격이 1 이하가 될 때까지 스왑만 반복 */
function forceEqualizeNightSpread(
  data: WorkbookSchedule,
  month: MonthSchedule,
  nightCounts: Record<string, number>
) {
  const pool = nurses(month);
  if (pool.length === 0) return;

  for (let pass = 0; pass < month.daysInMonth * pool.length; pass++) {
    const counts = pool.map((m) => countShift(month, m.name, 'N'));
    const minN = Math.min(...counts);
    const maxN = Math.max(...counts);
    if (maxN - minN <= 1) break;

    const needy = pool.filter((m) => countShift(month, m.name, 'N') === minN);
    const donors = pool.filter((m) => countShift(month, m.name, 'N') === maxN);

    let progress = false;
    for (const target of needy) {
      for (const giver of donors) {
        if (giver.name === target.name) continue;
        if (trySwapNightToNeedy(data, month, giver, target, nightCounts)) {
          progress = true;
          break;
        }
      }
      if (progress) break;
    }
    if (!progress) break;
  }
}



function tryAssignNightBlock(

  data: WorkbookSchedule,

  month: MonthSchedule,

  member: StaffMember,

  nightCounts: Record<string, number>

): boolean {

  for (let day = 1; day < month.daysInMonth; day++) {
    if (mustRestAfterDoubleNight(data, month, day, member.name)) continue;
    if (mustRestAfterDoubleNight(data, month, day + 1, member.name)) continue;

    const s1 = getShift(month, day, member.name);
    const s2 = getShift(month, day + 1, member.name);

    if (s1 && s1 !== 'Off') continue;
    if (s2 && s2 !== 'Off') continue;



    if (countNightOnDay(month, day) >= 2 && !s1) continue;

    if (countNightOnDay(month, day + 1) >= 2 && !s2) continue;



    const teamHasN1 = teamNurses(month, member.team).some(

      (m) => m.name !== member.name && getShift(month, day, m.name) === 'N'

    );

    const teamHasN2 = teamNurses(month, member.team).some(

      (m) => m.name !== member.name && getShift(month, day + 1, m.name) === 'N'

    );

    if (teamHasN1 && s1 !== 'N') continue;

    if (teamHasN2 && s2 !== 'N') continue;



    if (!canAssignNightRelaxed(data, month, day, member)) continue;

    const day2Continuing =
      getShift(month, day, member.name) === 'N' || mustContinueNight(data, month, day + 1, member.name);
    if (day2Continuing) {
      if (countShift(month, member.name, 'N') >= MAX_NIGHT_PER_MONTH) continue;
    } else if (!canAssignNightRelaxed(data, month, day + 1, member)) {
      continue;
    }



    const addNights = (!s1 ? 1 : 0) + (!s2 ? 1 : 0);
    const afterBlock = countShift(month, member.name, 'N') + addNights;

    if (afterBlock > MAX_NIGHT_PER_MONTH) continue;



    if (!s1) setShift(month, day, member.name, 'N');

    if (!s2) setShift(month, day + 1, member.name, 'N');

    return true;

  }

  return false;

}



function scheduleMonth(

  data: WorkbookSchedule,

  month: MonthSchedule,

  nightCounts: Record<string, number>

) {

  for (let day = 1; day <= month.daysInMonth; day++) {
    applyNightBlockRestForDay(data, month, day);
    applyNightContinuationsForDay(data, month, day, nightCounts);
    applyWantedPreferencesForDay(data, month, day, nightCounts);
    assignHeadNurse(month, day);
    assignCoverageForDay(data, month, day, nightCounts);
    fillEmptyForDay(data, month, day, nightCounts);
    enforceDailyCoverageForDay(data, month, day, nightCounts);
    enforceDailyCoverageForDay(data, month, day, nightCounts);
  }

  for (let day = 1; day <= month.daysInMonth; day++) {
    enforceDailyCoverageForDay(data, month, day, nightCounts);
  }

  enforceMaxNightPerMonth(data, month, nightCounts);
  balanceNightFairness(data, month, nightCounts);
  enforceMaxNightPerMonth(data, month, nightCounts);

  fillRemainingOffQuota(data, month, nightCounts);
  fillAllRemainingEmpty(data, month, nightCounts);

  for (let day = 1; day <= month.daysInMonth; day++) {
    enforceDailyCoverageForDay(data, month, day, nightCounts);
  }

  for (let pass = 0; pass < 3; pass++) {
    fillRemainingOffQuota(data, month, nightCounts);
    balanceOffFairness(data, month, nightCounts);
    for (let day = 1; day <= month.daysInMonth; day++) {
      enforceDailyCoverageForDay(data, month, day, nightCounts);
    }
  }

  for (let pass = 0; pass < 5; pass++) {
    balanceNightFairness(data, month, nightCounts);
    enforceMaxNightPerMonth(data, month, nightCounts);
    for (let day = 1; day <= month.daysInMonth; day++) {
      enforceDailyCoverageForDay(data, month, day, nightCounts);
    }
  }

  forceEqualizeNightSpread(data, month, nightCounts);
  enforceMaxNightPerMonth(data, month, nightCounts);
  for (let day = 1; day <= month.daysInMonth; day++) {
    enforceDailyCoverageForDay(data, month, day, nightCounts);
  }
  forceEqualizeNightSpread(data, month, nightCounts);

  for (const member of nurses(month)) {
    nightCounts[member.name] = (nightCounts[member.name] ?? 0) + countShift(month, member.name, 'N');
  }
}



export function generateSchedule(data: WorkbookSchedule): WorkbookSchedule {

  const nightCounts = buildHistoricalNightCounts(data);



  for (const month of data.workingMonths) {

    for (let day = 1; day <= month.daysInMonth; day++) {

      for (const member of month.members) {

        const input = month.inputs[day]?.[member.name] ?? '';

        if (isPreferenceInput(input)) {

          setShift(month, day, member.name, '');

          continue;

        }

        setShift(month, day, member.name, input || '');

      }

    }

    scheduleMonth(data, month, nightCounts);

  }



  return data;

}



export function getStaffStats(data: WorkbookSchedule): Record<string, StaffStats> {

  const stats: Record<string, StaffStats> = {};

  for (const member of data.members) {

    stats[member.name] = { nightCount: 0, offCount: 0 };

  }



  const allMonths = getOrderedMonths(data);

  for (const month of allMonths) {

    for (const member of data.members) {

      stats[member.name]!.nightCount += countShift(month, member.name, 'N');

      stats[member.name]!.offCount += countShift(month, member.name, 'Off');

    }

  }

  return stats;

}


