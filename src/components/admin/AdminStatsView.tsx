import React, { useEffect, useRef, useState } from 'react';
import { Chart, registerables } from 'chart.js';
import { api } from '../../api';
import type { RouteKey } from '../../types';
import { SectionCard } from '../ui/Primitives';

Chart.register(...registerables);

function CanvasChart({
  type,
  labels,
  datasets,
  height = 240,
}: {
  type: 'bar' | 'line' | 'doughnut';
  labels: string[];
  datasets: Array<{ label: string; data: number[]; backgroundColor?: string | string[]; borderColor?: string; tension?: number }>;
  height?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    if (chartRef.current) chartRef.current.destroy();
    const isDark = document.documentElement.classList.contains('dark');
    const tickColor = isDark ? '#94a3b8' : '#64748b';
    const gridColor = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(100,116,139,0.12)';

    chartRef.current = new Chart(canvasRef.current, {
      type,
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: tickColor, font: { size: 11 } } },
        },
        scales: type === 'doughnut' ? undefined : {
          x: { ticks: { color: tickColor, font: { size: 11 } }, grid: { color: gridColor } },
          y: { ticks: { color: tickColor, font: { size: 11 } }, grid: { color: gridColor }, beginAtZero: true },
        },
      },
    });
    return () => {
      chartRef.current?.destroy();
    };
  }, [type, labels, datasets]);

  return (
    <div style={{ height }} className="relative w-full">
      <canvas ref={canvasRef} />
    </div>
  );
}

const DOW_LABELS = ['일', '월', '화', '수', '목', '금', '토'];
const HOURS = Array.from({ length: 16 }, (_, i) => i + 7);

export function AdminStatsView({ mode }: { mode: RouteKey }) {
  const kind =
    mode === 'adminStatSignList' ? 'sign' :
    mode === 'adminStatAttendList' ? 'attend' :
    mode === 'adminStatReserveList' ? 'reserve' :
    mode === 'adminStatSecurityList' ? 'security' : 'overview';

  const [includeDemo, setIncludeDemo] = useState(true);
  const [data, setData] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    api<Record<string, unknown>>(`/api/admin/stats?kind=${kind}&includeDemo=${includeDemo ? 'Y' : 'N'}`)
      .then(setData)
      .catch(() => setData(null));
  }, [kind, includeDemo]);

  const titles: Record<string, string> = {
    overview: '운영 종합 통계',
    sign: '전자결재 통계',
    attend: '근태 · 연차 통계',
    reserve: '자원 활용 통계',
    security: '보안 현황 통계',
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[18px] font-semibold">{titles[kind]}</h1>
          <p className="text-xs text-[var(--gw-muted)] mt-0.5">실시간 운영 지표 및 추이 분석</p>
        </div>
        <label className="inline-flex items-center gap-2 text-xs gw-soft px-3 py-1.5 rounded-[4px] border">
          <input type="checkbox" checked={includeDemo} onChange={(e) => setIncludeDemo(e.target.checked)} />
          시연(데모) 데이터 포함
        </label>
      </div>

      {!data ? (
        <div className="py-12 text-center text-sm text-[var(--gw-muted)]">통계를 불러오는 중...</div>
      ) : kind === 'overview' ? (
        <OverviewStats data={data} />
      ) : kind === 'sign' ? (
        <SignStats data={data} />
      ) : kind === 'attend' ? (
        <AttendStats data={data} />
      ) : kind === 'reserve' ? (
        <ReserveStats data={data} />
      ) : (
        <SecurityStats data={data} />
      )}
    </div>
  );
}

function Kpi({ label, value, accent }: { label: string; value: string | number; accent?: string }) {
  return (
    <div className="gw-surface border rounded-[4px] p-4">
      <div className="text-xs text-[var(--gw-muted)]">{label}</div>
      <div className="text-2xl font-bold tabular-nums mt-1" style={accent ? { color: accent } : undefined}>{value}</div>
    </div>
  );
}

function OverviewStats({ data }: { data: Record<string, unknown> }) {
  const kpi = (data.kpi || {}) as Record<string, number>;
  const series = (data.series || []) as Array<{ date: string; logins: number; signs: number; posts: number }>;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Kpi label="재직 인원" value={`${kpi.totalActive ?? 0}명`} />
        <Kpi label="오늘 출근" value={`${kpi.checkedIn ?? 0}명`} accent="#16a34a" />
        <Kpi label="지각 / 휴가" value={`${kpi.lateToday ?? 0} / ${kpi.leaveToday ?? 0}`} />
        <Kpi label="지연 결재 (3일+)" value={`${kpi.delayedDocs ?? 0}건`} accent={kpi.delayedDocs ? '#dc2626' : undefined} />
      </div>
      <SectionCard title="최근 14일 활동 추이">
        <CanvasChart
          type="line"
          labels={series.map((s) => s.date)}
          datasets={[
            { label: '로그인', data: series.map((s) => s.logins), borderColor: '#2563eb', backgroundColor: 'rgba(37,99,235,0.2)', tension: 0.3 },
            { label: '결재 기안', data: series.map((s) => s.signs), borderColor: '#16a34a', backgroundColor: 'rgba(22,163,74,0.2)', tension: 0.3 },
            { label: '게시글', data: series.map((s) => s.posts), borderColor: '#d97706', backgroundColor: 'rgba(217,119,6,0.2)', tension: 0.3 },
          ]}
          height={280}
        />
      </SectionCard>
    </div>
  );
}

function SignStats({ data }: { data: Record<string, unknown> }) {
  const kpi = (data.kpi || {}) as Record<string, number>;
  const byMonth = (data.byMonth || []) as Array<{ month: string; done: number; rejected: number; ongoing: number; expense: number }>;
  const byType = (data.byType || []) as Array<{ name: string; count: number }>;
  const byDept = (data.byDept || []) as Array<{ name: string; count: number; expense: number }>;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Kpi label="전체 문서" value={`${kpi.total ?? 0}건`} />
        <Kpi label="완료율" value={`${kpi.doneRate ?? 0}%`} accent="#16a34a" />
        <Kpi label="반려율" value={`${kpi.rejectRate ?? 0}%`} accent="#dc2626" />
        <Kpi label="집행 금액 합계" value={`${(kpi.totalExpense ?? 0).toLocaleString()}원`} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SectionCard title="월별 처리 현황">
          <CanvasChart
            type="bar"
            labels={byMonth.map((m) => m.month)}
            datasets={[
              { label: '완료', data: byMonth.map((m) => m.done), backgroundColor: '#16a34a' },
              { label: '진행 중', data: byMonth.map((m) => m.ongoing), backgroundColor: '#2563eb' },
              { label: '반려', data: byMonth.map((m) => m.rejected), backgroundColor: '#dc2626' },
            ]}
          />
        </SectionCard>
        <SectionCard title="양식별 비율">
          <CanvasChart
            type="doughnut"
            labels={byType.map((t) => t.name)}
            datasets={[
              { label: '건수', data: byType.map((t) => t.count), backgroundColor: ['#2563eb', '#16a34a', '#d97706', '#7e57c2', '#00838f'] },
            ]}
          />
        </SectionCard>
      </div>
      <SectionCard title="부서별 기안 · 지출">
        <table className="w-full text-[13px] border-collapse">
          <thead>
            <tr className="border-b border-[var(--gw-line)] gw-soft text-[12px] text-[var(--gw-muted)] text-left">
              <th className="py-2 px-3">부서</th>
              <th className="py-2 px-3">기안 건수</th>
              <th className="py-2 px-3 text-right">승인 금액</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--gw-row-line)]">
            {byDept.map((d) => (
              <tr key={d.name}>
                <td className="py-2 px-3 font-medium">{d.name}</td>
                <td className="py-2 px-3 tabular-nums">{d.count}건</td>
                <td className="py-2 px-3 tabular-nums text-right">{d.expense.toLocaleString()}원</td>
              </tr>
            ))}
          </tbody>
        </table>
      </SectionCard>
    </div>
  );
}

function AttendStats({ data }: { data: Record<string, unknown> }) {
  const kpi = (data.kpi || {}) as Record<string, number>;
  const leaveRows = (data.leaveRows || []) as Array<{ userNm: string; deptNm: string; base: number; adjust: number; used: number; remain: number }>;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Kpi label="지각 건수" value={`${kpi.late ?? 0}회`} accent={kpi.late ? '#dc2626' : undefined} />
        <Kpi label="퇴근 누락" value={`${kpi.missingEnd ?? 0}건`} accent={kpi.missingEnd ? '#d97706' : undefined} />
        <Kpi label="평균 근무시간" value={`${kpi.avgHours ?? 0}h`} />
        <Kpi label="연차 사용률" value={`${kpi.leaveUseRate ?? 0}%`} />
      </div>
      <SectionCard title="직원별 잔여 연차 현황">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--gw-line)] gw-soft text-[12px] text-[var(--gw-muted)] text-left">
                <th className="py-2 px-3">이름</th>
                <th className="py-2 px-3">부서</th>
                <th className="py-2 px-3">기본</th>
                <th className="py-2 px-3">조정</th>
                <th className="py-2 px-3">사용</th>
                <th className="py-2 px-3">잔여</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--gw-row-line)]">
              {leaveRows.map((r, i) => (
                <tr key={i}>
                  <td className="py-2 px-3 font-medium">{r.userNm}</td>
                  <td className="py-2 px-3 text-[var(--gw-muted)]">{r.deptNm}</td>
                  <td className="py-2 px-3 tabular-nums">{r.base}</td>
                  <td className="py-2 px-3 tabular-nums">{r.adjust}</td>
                  <td className="py-2 px-3 tabular-nums">{r.used}</td>
                  <td className="py-2 px-3 tabular-nums font-bold gw-text-primary">{r.remain}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}

function ReserveStats({ data }: { data: Record<string, unknown> }) {
  const kpi = (data.kpi || {}) as Record<string, number>;
  const heatmap = (data.heatmap || []) as number[][];
  const byResource = (data.byResource || []) as Array<{ rsName: string; count: number; hours: number }>;
  const maxVal = Math.max(1, ...heatmap.flat());

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <Kpi label="총 예약 건수" value={`${kpi.totalReserves ?? 0}건`} />
        <Kpi label="등록 자원 수" value={`${kpi.totalResources ?? 0}개`} />
        <Kpi label="미사용 자원" value={`${kpi.unusedResources ?? 0}개`} />
      </div>
      <SectionCard title="요일 · 시간대별 예약 밀집도">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-[11px] border-collapse">
            <thead>
              <tr>
                <th className="p-1.5 text-left w-12">요일</th>
                {HOURS.map((h) => <th key={h} className="p-1 text-center tabular-nums text-[var(--gw-muted)]">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {DOW_LABELS.map((dl, dow) => (
                <tr key={dl}>
                  <td className="p-1.5 font-medium">{dl}</td>
                  {HOURS.map((_, hIdx) => {
                    const cnt = heatmap[dow]?.[hIdx] || 0;
                    const alpha = cnt ? 0.2 + (cnt / maxVal) * 0.75 : 0.05;
                    return (
                      <td key={hIdx} className="p-0.5">
                        <div
                          title={`${dl}요일 ${hIdx + 7}시: ${cnt}건`}
                          className="h-7 rounded flex items-center justify-center tabular-nums"
                          style={{
                            backgroundColor: cnt ? `rgba(37, 99, 235, ${alpha})` : 'rgba(148,163,184,0.1)',
                            color: alpha > 0.55 ? '#fff' : undefined,
                          }}
                        >
                          {cnt || ''}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
      <SectionCard title="자원별 이용 시간">
        <CanvasChart
          type="bar"
          labels={byResource.map((r) => r.rsName)}
          datasets={[{ label: '이용 시간(h)', data: byResource.map((r) => r.hours), backgroundColor: '#2563eb' }]}
        />
      </SectionCard>
    </div>
  );
}

function SecurityStats({ data }: { data: Record<string, unknown> }) {
  const kpi = (data.kpi || {}) as Record<string, number>;
  const adminsNoOtp = (data.adminsNoOtp || []) as Array<{ userId: string; userNm: string }>;
  const ipFails = (data.ipFails || []) as Array<{ ip: string; count: number }>;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Kpi label="로그인 성공 (30일)" value={kpi.logins ?? 0} />
        <Kpi label="로그인 실패 (30일)" value={kpi.fails ?? 0} accent={kpi.fails ? '#dc2626' : undefined} />
        <Kpi label="2FA 등록 인원" value={`${kpi.otpCount ?? 0}명`} />
        <Kpi label="2FA 미설정 관리자" value={`${kpi.adminsNoOtpCount ?? 0}명`} accent={kpi.adminsNoOtpCount ? '#d97706' : '#16a34a'} />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <SectionCard title="2단계 인증 미설정 관리자">
          {adminsNoOtp.length === 0 ? <div className="text-xs text-[var(--gw-muted)] py-4">모든 관리자가 2FA를 설정했습니다.</div> : (
            <ul className="divide-y text-sm">
              {adminsNoOtp.map((a) => <li key={a.userId} className="py-2">{a.userNm} ({a.userId})</li>)}
            </ul>
          )}
        </SectionCard>
        <SectionCard title="로그인 실패 상위 IP">
          {ipFails.length === 0 ? <div className="text-xs text-[var(--gw-muted)] py-4">최근 로그인 실패 기록이 없습니다.</div> : (
            <ul className="divide-y text-sm">
              {ipFails.map((x) => (
                <li key={x.ip} className="flex justify-between py-2">
                  <span className="font-mono">{x.ip}</span>
                  <span className="font-semibold text-red-600 tabular-nums">{x.count}회</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
