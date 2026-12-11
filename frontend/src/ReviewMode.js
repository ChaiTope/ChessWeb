import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import Board from './Board';
import ReviewVariation from './ReviewVariation';
import { analyzeReview, formatReviewScore, graphStrength, nextReviewBranch, parseReviewPgn } from './review';

function MoveCommentary({ commentary, actualReply }) {
  if (!commentary) return null;
  return <div className="review-coach">
    <h3>{commentary.title}</h3>
    <p>{commentary.body}</p>
    {actualReply && <p className="review-note">실전 다음 수: <strong>{actualReply.label}</strong></p>}
    {commentary.response && <p className="review-note">엔진 추천 응수: <strong>{commentary.response}</strong></p>}
    {commentary.alternative && <p className="review-note">추천 수순: <strong>{commentary.alternative}</strong></p>}
  </div>;
}

function ReviewTimeline({ game, result, color, width, onReset, orientation, onFlip, onReanalyze }) {
  const [selected, setSelected] = useState(0);
  const variationMainLine = useMemo(() => game.moves.slice(0, selected), [game.moves, selected]);
  const [playback, setPlayback] = useState(null);
  const [retryLabel, setRetryLabel] = useState(null);
  const boardColumn = useRef(null);
  const { points, moments, drills, phases } = result;
  const [phaseFilter, setPhaseFilter] = useState(null);
  const visibleMoments = phaseFilter ? moments.filter(m => points[m.ply].phase === phaseFilter) : moments;
  const nextBranch = nextReviewBranch(visibleMoments, selected);

  const highlights = useMemo(() => points.filter(entry => entry.commentary?.positive && (!phaseFilter || entry.phase === phaseFilter))
    .sort((a, b) => b.commentary.highlightWeight - a.commentary.highlightWeight).slice(0, 4)
    .sort((a, b) => a.ply - b.ply), [points, phaseFilter]);
  const { label, score, move, commentary } = points[selected];
  const last = points.length - 1;
  const markers = useMemo(() => new Map(moments.map(m => [m.ply, m])), [moments]);
  const current = markers.get(selected);
  const canRetry = Boolean(current || drills.some(m => m.ply === selected));
  const turns = useMemo(() => {
    const rows = new Map();
    for (const entry of points.slice(1)) {
      const number = entry.move.before.split(' ')[5];
      if (!rows.has(number)) rows.set(number, { number });
      rows.get(number)[entry.move.color] = entry;
    }
    return [...rows.values()];
  }, [points]);
  const activeMove = useRef(null);
  useEffect(() => {
    const button = activeMove.current;
    const list = button?.closest('.review-moves');
    if (!list) return;
    const item = button.getBoundingClientRect();
    const visible = list.getBoundingClientRect();
    if (item.top < visible.top || item.bottom > visible.bottom) {
      list.scrollTop += item.top - visible.top - list.clientHeight / 3;
    }
  }, [selected]);

  // Advance after each rendered position rather than queuing all moves at once.
  useEffect(() => {
    if (!playback) return;
    const timer = window.setTimeout(() => {
      const next = selected + 1;
      setSelected(next);
      if (next >= playback.target) setPlayback(null);
    }, playback.delay);
    return () => window.clearTimeout(timer);
  }, [playback, selected]);

  function navigate(ply) {
    setPlayback(null);
    setRetryLabel(null);

    setSelected(Math.max(0, Math.min(last, ply)));
  }

  function toggleBranchPlayback() {
    if (playback) { setPlayback(null); return; }
    if (!nextBranch) return;
    setRetryLabel(null);
    const distance = nextBranch.ply - selected;
    setPlayback({ target: nextBranch.ply, delay: distance > 18 ? 130 : 220 });
  }

  const x = ply => 12 + ply / last * 576;
  const y = entry => 60 - graphStrength(entry.score) * 51;
  const graphLine = points.map(entry => x(entry.ply) + ',' + y(entry)).join(' ');
  const verdict = score.kind === 'mate' && score.terminal
    ? (score.value > 0 ? '내 체크메이트' : '상대 체크메이트')
    : score.value === 0 ? '균형' : score.value > 0 ? '내 쪽 유리' : '상대 쪽 유리';

  return <>
    <div className="review-match">
      <span>{game.headers.White || '백'} vs {game.headers.Black || '흑'}</span>
      <div className="review-actions">
        <button type="button" onClick={onFlip}>보드 뒤집기</button>
        {orientation !== (color === 'w' ? 'white' : 'black') &&
          <button type="button" onClick={onReanalyze}>현재 방향으로 다시 분석</button>}
        <button type="button" onClick={onReset}>다른 기보</button>
      </div>
    </div>
    <section className="side-panel review-phases" aria-label="구간별 복기 점수">
      <div className="review-overview-head">
        <div><p className="eyebrow">내 진영 · {color === 'w' ? '백' : '흑'}</p><h2>구간별 복기 점수</h2></div>
        <button type="button" aria-pressed={phaseFilter === null} onClick={() => setPhaseFilter(null)}>전체 보기</button>
      </div>
      <div className="review-phase-grid">
        {phases.map(phase => <button key={phase.id} type="button" disabled={phase.jump === null}
          aria-pressed={phaseFilter === phase.id}
          aria-label={phase.label + (phase.score === null ? ', 채점할 수 없음' : ', ' + phase.score + '점, 내 수 ' + phase.count + '개')}
          onClick={() => { setPhaseFilter(phase.id); navigate(phase.jump); }}>
          <span>{phase.label}</span><strong>{phase.score === null ? '—' : phase.score + '점'}</strong>
          <small>{phase.count ? '내 수 ' + phase.count + '개' : phase.jump === null ? '도달하지 않음' : '채점할 내 수 없음'}</small>
        </button>)}
      </div>
      <details className="review-note"><summary>점수 기준</summary>
        <p>엔진 최선과 비교해 내 수가 놓친 평가를 100점 기준으로 요약해. 선택지가 하나인 수는 빼고, 구간을 누르면 평가를 가장 많이 잃은 내 수부터 보여줘. 이미 크게 유리하거나 불리하면 같은 평가 차이도 덜 반영해. 체스닷컴 정확도와는 다른 ChessWeb 자체 지표야.</p>
        <p>기본 시작에서 초반 최대 10수는 오프닝. 말이 빠르게 줄면 더 일찍 미들게임으로 넘어가고, 남은 퀸·룩·비숍·나이트가 충분히 줄면 엔드게임으로 봐.</p>
      </details>
    </section>
    <section className="side-panel review-overview" aria-label="경기 흐름">
      <div className="review-overview-head">
        <div><p className="eyebrow">경기 흐름 · 내 기준 ({color === 'w' ? '백' : '흑'})</p><strong>{label}</strong></div>
        <output className="review-verdict">{verdict} <strong>{formatReviewScore(score)}</strong></output>
      </div>
      <div className="review-plot">
        <svg viewBox="0 0 600 120" preserveAspectRatio="none" aria-label="전체 수순 평가 그래프"
          onClick={event => {
            const rect = event.currentTarget.getBoundingClientRect();
            const chartX = (event.clientX - rect.left) / rect.width * 600;
            navigate(Math.round((chartX - 12) / 576 * last));
          }}>
          <rect x="0" y="0" width="600" height="60" fill="#eaf5ed" />
          <rect x="0" y="60" width="600" height="60" fill="#f9efed" />
          <line x1="0" y1="60" x2="600" y2="60" stroke="#8f9e95" strokeDasharray="4 4" />
          <polyline points={graphLine} fill="none" stroke="#254b46" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          {moments.map(m => <circle key={m.ply} cx={x(m.ply)} cy={y(points[m.ply])} r="3.5"
            fill={m.isOwn ? '#b6533f' : '#187652'}><title>{m.label} · {m.isOwn ? '내 실수' : '상대 실수'}</title></circle>)}
          <line x1={x(selected)} x2={x(selected)} y1="0" y2="120" stroke="#234642" opacity=".45" />
          <circle cx={x(selected)} cy={y(points[selected])} r="5.5" fill="#254b46" stroke="white" strokeWidth="2" />
        </svg>
      </div>
      <div className="review-overview-axis"><span>시작</span><span>{points[last].label}</span></div>
      <input className="review-scrubber" aria-label="그래프에서 수순 선택" aria-valuetext={label}
        type="range" min={0} max={last} value={selected} onChange={event => navigate(Number(event.target.value))} />
      <p className="review-note">위는 내 쪽, 아래는 상대 쪽 우세. 점은 평가가 크게 떨어진 수야. 주황은 내 수, 초록은 상대 수. 그래프나 수순을 눌러 이동해.</p>
    </section>
    <section className="workspace review-workspace">
      <div className="board-column" ref={boardColumn}>
        {retryLabel && <p className="review-retry-note" role="status">{retryLabel} 직전이야. 같은 판에서 다른 수를 둬 봐.</p>}
        <ReviewVariation width={width} orientation={orientation} color={color} startFen={points[0].fen} realFen={points[selected].fen}
          mainLine={variationMainLine} base={score} label={label} lastMove={move} playback={Boolean(playback)}>
        <div className="review-actions" aria-label="수순 이동">
          <button type="button" disabled={!selected} onClick={() => navigate(0)}>처음</button>
          <button type="button" disabled={!selected} onClick={() => navigate(selected - 1)}>이전 수</button>
          <button type="button" className="review-next-branch" disabled={!playback && !nextBranch}
            title={playback ? '현재 수에서 정지' : nextBranch ? nextBranch.label + '까지 한 수씩 재생' : '선택한 범위에 다음 분기 없음'}
            onClick={toggleBranchPlayback}>{playback ? '재생 정지' : '다음 분기'}</button>
          <button type="button" disabled={selected === last} onClick={() => navigate(selected + 1)}>다음 수</button>
          <button type="button" disabled={selected === last} onClick={() => navigate(last)}>마지막</button>
        </div>
        </ReviewVariation>
      </div>
      <aside className="side-panel review-panel review-navigation">
        <h2>{phaseFilter ? phases.find(phase => phase.id === phaseFilter).label + ' ' : ''}분기점 <small>{visibleMoments.length}개</small></h2>
        {visibleMoments.length ? <div className="review-branches">
          {visibleMoments.map(m => <button key={m.ply} type="button" aria-pressed={selected === m.ply}
            title={m.isOwn ? '내 실수' : '상대 실수'} data-own={m.isOwn} onClick={() => navigate(m.ply)}>{m.label}</button>)}
        </div> : <p className="review-note">이 분석에서 큰 평가 변화는 없었어.</p>}
        {canRetry && <div className="review-branch-detail">
          <p>{current ? (current.isOwn ? '내 실수' : '상대 실수') + ' · ' : ''}내 평가 <strong>{formatReviewScore(points[selected - 1].score)} → {formatReviewScore(score)}</strong></p>
          <button type="button" onClick={() => {
            navigate(selected - 1);
            setRetryLabel(label);
            boardColumn.current?.scrollIntoView({ block: 'nearest' });
          }}>이 수 다시 두기</button>
        </div>}
        {highlights.length > 0 && <><h2>내가 잘 둔 수</h2><div className="review-branches">
          {highlights.map(entry => <button key={entry.ply} type="button" aria-pressed={selected === entry.ply}
            onClick={() => navigate(entry.ply)}>{entry.label}</button>)}
        </div></>}
        <MoveCommentary commentary={commentary} actualReply={points[selected + 1]} />

        <h2>전체 수순</h2>
        <div className="review-moves">
          <button type="button" aria-current={selected === 0 ? 'step' : undefined} onClick={() => navigate(0)}>시작 위치</button>
          <table aria-label="전체 수순"><thead><tr><th scope="col">수</th><th scope="col">백</th><th scope="col">흑</th></tr></thead>
            <tbody>{turns.map(row => <tr key={row.number}><th scope="row">{row.number}</th>
              {['w', 'b'].map(side => <td key={side}>{row[side] && <button type="button"
                aria-label={row[side].label} aria-current={selected === row[side].ply ? 'step' : undefined}
                ref={selected === row[side].ply ? activeMove : null} onClick={() => navigate(row[side].ply)}>
                {row[side].move.san}{markers.has(row[side].ply) && <i className="review-move-dot" data-own={markers.get(row[side].ply).isOwn} />}
              </button>}</td>)}
            </tr>)}</tbody>
          </table>
        </div>
      </aside>
    </section>
  </>;
}

export default function ReviewMode({ onExit, initialOrientation = 'white' }) {
  const [pgn, setPgn] = useState('');
  const [orientation, setOrientation] = useState(initialOrientation);
  const nextColor = orientation === 'white' ? 'w' : 'b';
  const [analysisColor, setAnalysisColor] = useState(nextColor);
  const previewFen = useMemo(() => {
    try { return parseReviewPgn(pgn).moves[0].before; }
    catch { return new Chess().fen(); }
  }, [pgn]);
  const flipBoard = () => setOrientation(current => current === 'white' ? 'black' : 'white');
  const [error, setError] = useState('');
  const [game, setGame] = useState(null);
  const [result, setResult] = useState(null);
  const [progress, setProgress] = useState(null);
  const active = useRef(null);
  const [width, setWidth] = useState(() => Math.min(440, window.innerWidth - 32));
  useEffect(() => {
    const resize = () => setWidth(Math.min(440, window.innerWidth - 32));
    window.addEventListener('resize', resize);
    return () => { window.removeEventListener('resize', resize); active.current?.abort(); };
  }, []);

  async function startReview(event) {
    event.preventDefault();
    setError('');
    try {
      const parsed = parseReviewPgn(pgn);
      active.current?.abort();
      const controller = new AbortController();
      active.current = controller;
      setGame(parsed);
      setAnalysisColor(nextColor);
      setProgress([0, parsed.moves.length]);
      setResult(null);
      const result = await analyzeReview(parsed, nextColor, (done, total) => setProgress([done, total]), controller.signal);
      if (!controller.signal.aborted) setResult(result);
    } catch (reason) {
      if (reason.name !== 'AbortError') setError(reason.message);
    } finally { setProgress(null); }
  }

  return <main className="app-shell">
    <header className="app-header">
      <div><p className="eyebrow">ChessWeb</p><h1>내 경기 복기</h1></div>
      <div className="review-actions"><button type="button" onClick={onExit}>분석 보드로</button></div>
    </header>
        {result ? <ReviewTimeline game={game} result={result} color={analysisColor} width={width} orientation={orientation}
        onFlip={flipBoard} onReanalyze={startReview} onReset={() => setResult(null)} />
      : <form className="side-panel review-import" onSubmit={startReview}>
      <p>PGN 한 판을 넣으면 전 수순의 평가 그래프와 주요 분기점을 보여줘. 기보는 이 브라우저에서만 처리해.</p>
      <label>경기 기보 (PGN)
        <textarea rows={8} value={pgn} onChange={e => setPgn(e.target.value)} disabled={Boolean(progress)}
          placeholder={'[Event "Live Chess"]\n\n1. e4 e5 2. Nf3 ...'} />
      </label>
      <div className="review-actions">
        <button type="button" onClick={flipBoard} disabled={Boolean(progress)}>보드 뒤집기</button>
        <button type="submit" disabled={Boolean(progress)}>전체 경기 분석 · {nextColor === 'w' ? '백' : '흑'} 기준</button>
        {progress && <button type="button" onClick={() => active.current?.abort()}>중단</button>}
      </div>
      <div className="review-setup-preview">
        <p className="review-note">보드 아래쪽이 내 진영: <strong>{nextColor === 'w' ? '백' : '흑'}</strong></p>
        <Board boardId="review-setup-board" width={Math.min(270, width)} fen={previewFen}
          orientation={orientation} canDragPiece={() => false} />
      </div>
      {progress && <p role="status">분석 중 · {progress[0]} / {progress[1]} 수</p>}
      {error && <p role="alert">{error}</p>}
    </form>}
  </main>;
}
