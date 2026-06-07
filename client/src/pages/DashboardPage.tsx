import { ChangeEvent, useEffect, useState } from 'react';
import { api, ScheduleData, StaffMember, WorkingMonth } from '../api';
import { useAuth } from '../context/AuthContext';

const NURSE_SHIFTS = ['', 'D', 'E', 'N', 'Off'];
const HN_SHIFTS = ['', 'M', 'Off'];

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function getWantedCode(month: WorkingMonth, day: number, name: string): string | null {
  const code = month.wanted?.[String(day)]?.[name];
  if (code === 'W' || code === 'WO' || code === 'WD' || code === 'WE') return code;
  return null;
}

function wantedLabel(code: string): string {
  if (code === 'WD') return 'WD - Day 희망';
  if (code === 'WE') return 'WE - Evening 희망';
  if (code === 'WO' || code === 'W') return `${code} - Off 희망`;
  return code;
}

interface MonthTableProps {
  month: WorkingMonth;
  members: StaffMember[];
  onShiftChange: (sheetName: string, day: number, name: string, value: string) => void;
}

function MonthTable({ month, members, onShiftChange }: MonthTableProps) {
  return (
    <section className="card schedule-section">
      <div className="schedule-title">
        <h2>
          {month.month}월 근무표
          <span className="sheet-tag">{month.sheetName}</span>
        </h2>
        <div className="badges">
          <span className="badge">Off Count {month.offCount}</span>
          <span className="badge">{members.length}명</span>
        </div>
      </div>

      <div className="table-wrap">
        <table className="schedule-table">
          <thead>
            <tr>
              <th className="sticky-col">이름</th>
              <th>조</th>
              {Array.from({ length: month.daysInMonth }, (_, i) => (
                <th key={i + 1}>{i + 1}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {members.map((member) => {
              const options = member.isHeadNurse ? HN_SHIFTS : NURSE_SHIFTS;
              return (
                <tr key={member.name} className={member.isHeadNurse ? 'hn-row' : ''}>
                  <td className="sticky-col name-cell">{member.name}</td>
                  <td>{member.team}</td>
                  {Array.from({ length: month.daysInMonth }, (_, i) => {
                    const day = i + 1;
                    const value = month.shifts[String(day)]?.[member.name] ?? '';
                    const wanted = getWantedCode(month, day, member.name);
                    return (
                      <td key={day} className={wanted ? 'wanted-cell' : ''}>
                        <select
                          value={value}
                          title={wanted ? wantedLabel(wanted) : undefined}
                          onChange={(e) =>
                            onShiftChange(month.sheetName, day, member.name, e.target.value)
                          }
                          className={`shift-select shift-${value || 'empty'}`}
                        >
                          {options.map((opt) => (
                            <option key={opt || 'empty'} value={opt}>
                              {wanted && !value ? wanted : opt || '-'}
                            </option>
                          ))}
                        </select>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function DashboardPage() {
  const { user, logout } = useAuth();
  const [schedule, setSchedule] = useState<ScheduleData | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    api
      .getCurrentSchedule()
      .then((res) => setSchedule(res.data))
      .catch((err) => setError(err instanceof Error ? err.message : '불러오기 실패'))
      .finally(() => setLoading(false));
  }, []);

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setMessage('');
    setUploading(true);
    try {
      const res = await api.uploadSchedule(file);
      setSchedule(res.data);
      setMessage(
        res.message ??
          'Excel을 분석해 근무를 자동 편성했습니다. 확인 후 저장하거나 Excel로 다운로드하세요.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '업로드 실패');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSave = async () => {
    if (!schedule) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const res = await api.saveSchedule(schedule);
      setSchedule(res.data);
      setMessage('근무표가 저장되었습니다.');
    } catch (err) {
      setError(err instanceof Error ? err.message : '저장 실패');
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = async () => {
    setError('');
    setMessage('');
    try {
      const blob = await api.downloadSchedule();
      const label = schedule?.workingMonths.map((m) => `${m.month}월`).join('_') ?? '근무표';
      downloadBlob(blob, `근무표_${label}.xlsx`);
      setMessage('_working 시트에 편성된 Excel을 다운로드했습니다. 구글 시트에 업로드해 확인하세요.');
    } catch (err) {
      setError(err instanceof Error ? err.message : '다운로드 실패');
    }
  };

  const updateShift = (sheetName: string, day: number, name: string, value: string) => {
    if (!schedule) return;
    setSchedule({
      ...schedule,
      workingMonths: schedule.workingMonths.map((wm) => {
        if (wm.sheetName !== sheetName) return wm;
        const dayKey = String(day);
        return {
          ...wm,
          shifts: {
            ...wm.shifts,
            [dayKey]: {
              ...(wm.shifts[dayKey] ?? {}),
              [name]: value,
            },
          },
        };
      }),
    });
  };

  if (loading) {
    return (
      <div className="page-center">
        <p className="muted">근무표 불러오는 중...</p>
      </div>
    );
  }

  return (
    <div className="dashboard">
      <header className="dashboard-header">
        <div>
          <h1>슬기로운 수간호사 생활</h1>
          <p className="muted">{user?.email}</p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={logout}>
          로그아웃
        </button>
      </header>

      <section className="toolbar card">
        <div className="toolbar-actions">
          <label className={`btn btn-primary file-btn ${uploading ? 'disabled' : ''}`}>
            {uploading ? '편성 중...' : 'Excel 업로드 · 자동 편성'}
            <input type="file" accept=".xlsx,.xls" onChange={handleUpload} hidden disabled={uploading} />
          </label>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleDownload}
            disabled={!schedule}
          >
            Excel 다운로드
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleSave}
            disabled={!schedule || saving}
          >
            {saving ? '저장 중...' : '저장'}
          </button>
        </div>
        <p className="help-text">
          구글 시트에서 Excel(.xlsx)로 내려받아 업로드하세요. 01~06월 참고 데이터와 7월_working,
          8월_working 시트를 읽어 자동 편성합니다. 희망 입력: W/WO=Off, WD=Day, WE=Evening.
          Off Count는 해당 월 휴무(공휴일) 수입니다.
        </p>
        {message && <p className="form-success">{message}</p>}
        {error && <p className="form-error">{error}</p>}
      </section>

      {!schedule ? (
        <section className="card empty-state">
          <h2>근무표를 업로드해 주세요</h2>
          <p>
            기존 01~06월 편성과 7월_working, 8월_working 시트가 포함된 Excel을 업로드하면
            규칙에 맞게 2개월 근무를 자동 편성합니다.
          </p>
        </section>
      ) : (
        <>
          {schedule.referenceMonths.length > 0 && (
            <section className="card info-banner">
              <strong>참고 월:</strong>{' '}
              {schedule.referenceMonths.map((m) => `${m.month}월`).join(', ')} 데이터를 반영했습니다.
              {schedule.teamCounts && (
                <>
                  {' '}
                  · 팀원 A {schedule.teamCounts.A}명 / B {schedule.teamCounts.B}명 / C{' '}
                  {schedule.teamCounts.C}명
                  {schedule.teamCounts.HN > 0 ? ` / HN ${schedule.teamCounts.HN}명` : ''}
                </>
              )}
            </section>
          )}
          {schedule.workingMonths.map((month) => (
            <MonthTable
              key={month.sheetName}
              month={month}
              members={schedule.members}
              onShiftChange={updateShift}
            />
          ))}
        </>
      )}
    </div>
  );
}
