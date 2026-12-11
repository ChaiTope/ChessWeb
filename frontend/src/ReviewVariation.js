import React, { useEffect, useMemo, useState } from 'react';
import Board from './Board';
import { Chess } from 'chess.js';
import { analyzeReviewPosition, formatReviewScore, graphStrength, moveUci, timelineScore, sanLine } from './review';
import { emptyVariation, playVariationMove, replayVariation, variationKey } from './variation';

const promotions = { q: '퀸', r: '룩', b: '비숍', n: '나이트' };
const noScores = {};

function TrialGraph({ base, path, scores }) {
  const scaleX = index => 12 + (index / Math.max(1, path.length)) * 336;
  const scaleY = score => 28 - graphStrength(score) * 23;
  const list = [base, ...path.map((_, index) => scores[variationKey(path.slice(0, index + 1))])];
  return <svg className="review-trial-graph" viewBox="0 0 360 56" role="img" aria-label="시험 수순 평가 그래프">
    <rect width="360" height="28" fill="#eaf5ed" />
    <rect y="28" width="360" height="28" fill="#f9efed" />
    <line y1="28" x2="360" y2="28" stroke="#7c9388" strokeDasharray="4 4" />
    {list.map((value, index) => value && <React.Fragment key={index}>
      {index > 0 && list[index - 1] && <line x1={scaleX(index - 1)} y1={scaleY(list[index - 1])}
        x2={scaleX(index)} y2={scaleY(value)} stroke="#255d52" strokeWidth="2" />}
      <circle cx={scaleX(index)} cy={scaleY(value)} r={index === path.length ? 4 : 3} fill="#255d52">
        <title>{index ? index + '번째 시험 수' : '실전 위치'} · {formatReviewScore(value)}</title>
      </circle>
    </React.Fragment>)}
  </svg>;
}

export default function ReviewVariation({ width, orientation, color, startFen, realFen, mainLine, label, base, lastMove, playback, children }) {
  const [sample, setSample] = useState(null);
  const [source, setSource] = useState(null);
  const [promotion, setPromotion] = useState(null);
  const [engineError, setEngineError] = useState(null);
  const active = sample?.mainLine === mainLine;
  const value = active ? sample.value : emptyVariation;
  const scores = active ? sample.scores : noScores;
  const trial = value.path.length > 0;
  const position = useMemo(() => trial ? replayVariation(startFen, mainLine, value.path) : new Chess(realFen),
    [trial, startFen, realFen, mainLine, value.path]);
  const fen = position.fen();
  const sideToMove = position.turn();
  const isOver = position.isGameOver() || (!trial && base.terminal);
  const pathId = variationKey(value.path);
  const cached = scores[pathId];
  const selectedFrom = !playback && source?.mainLine === mainLine ? source.square : null;
  const promotionOptions = !playback && promotion?.mainLine === mainLine ? promotion.options : null;
  const options = selectedFrom && !isOver ? position.moves({ square: selectedFrom, verbose: true }) : [];
  const styles = Object.fromEntries(options.map(m => [m.to, {
    background: 'radial-gradient(circle, rgba(34,90,80,.65) 18%, transparent 20%)',
  }]));
  if (lastMove && !trial) styles[lastMove.to] = { boxShadow: 'inset 0 0 0 3px #299786' };
  if (selectedFrom) styles[selectedFrom] = { boxShadow: 'inset 0 0 0 4px #219688' };
  const [engineReply, setEngineReply] = useState(null);

  useEffect(() => {
    // Any real-game navigation abandons temporary branches, including when we return later.
    setSample(null);
    setSource(null);
    setPromotion(null);
    setEngineError(null);
    setEngineReply(null);
  }, [mainLine, playback]);

  useEffect(() => {
    if (!trial || playback || cached) return undefined;
    const controller = new AbortController();
    const save = (score, line) => {
      if (controller.signal.aborted) return;
      setEngineReply({ mainLine, pathId, line });
      setSample(previous => previous?.mainLine === mainLine
        ? { ...previous, scores: { ...previous.scores, [pathId]: score } } : previous);
    };
    if (isOver) {
      const ending = fen.split(' ')[1];
      const final = position.isCheckmate() ? { kind: 'mate', value: 0, terminal: true } : { kind: 'cp', value: 0, terminal: true };
      save(timelineScore(final, ending, color), []);
    } else {
      analyzeReviewPosition(fen, controller.signal)
        .then(score => save(timelineScore(score, sideToMove, color), sanLine(fen, score.line, 3)))
        .catch(() => { if (!controller.signal.aborted) setEngineError({ mainLine, pathId }); });
    }
    return () => controller.abort();
  }, [trial, playback, cached, isOver, fen, mainLine, pathId, sideToMove, color, position]);

  function reset() {
    setSource(null); setPromotion(null); setEngineError(null); setEngineReply(null); setSample(null);
  }
  function change(next) {
    setSource(null); setPromotion(null); setEngineError(null);
    setSample({ mainLine, value: next, scores });
  }
  function play(candidate) {
    if (playback) return false;
    const next = playVariationMove(value, position, candidate);
    if (next) change(next);
    return false;
  }
  function playSquare(from, to) {
    const legal = position.moves({ square: from, verbose: true }).filter(m => m.to === to);
    if (!legal.length) return false;
    if (legal[0].promotion) { setPromotion({ mainLine, options: legal }); return false; }
    return play(moveUci(legal[0]));
  }
  function click(square) {
    if (playback || isOver || promotionOptions) return;
    if (selectedFrom && options.some(move => move.to === square)) { playSquare(selectedFrom, square); return; }
    setSource(position.get(square)?.color === sideToMove && selectedFrom !== square ? { mainLine, square } : null);
  }

  const lastTrial = trial ? value.nodes[pathId].label : null;
  const reply = engineReply?.mainLine === mainLine && engineReply.pathId === pathId ? engineReply.line : null;
  const failed = engineError?.mainLine === mainLine && engineError.pathId === pathId;
  return <>
    <div className="board-wrap"><Board boardId="review-timeline-board" width={width} fen={fen} orientation={orientation}
      squareStyles={styles} animationDurationInMs={playback ? 105 : 160}
      onSquareClick={({ square }) => click(square)}
      onPieceDrop={({ sourceSquare, targetSquare }) => targetSquare && !playback && !isOver && !promotionOptions
        ? playSquare(sourceSquare, targetSquare) : false}
      canDragPiece={({ square }) => !playback && !isOver && !promotionOptions && position.get(square)?.color === sideToMove} /></div>
    {promotionOptions && <div className="review-actions" aria-label="승격 선택">
      {promotionOptions.map(m => <button type="button" key={m.promotion} onClick={() => play(moveUci(m))}>{promotions[m.promotion]}</button>)}
      <button type="button" onClick={() => setPromotion(null)}>취소</button>
    </div>}
    {children}
    {!trial && !playback && !isOver && <p className="review-note review-trial-hint">이 위치에서 바로 말을 움직여 봐. 실전 수를 다시 두려면 한 수 뒤로 가면 돼.</p>}
    {trial && <section className="review-coach review-trial" aria-label="시험 수순 평가">
      <div className="review-overview-head"><div><p className="eyebrow">시험 수순 · {color === 'w' ? '백' : '흑'} 기준</p><strong>{lastTrial}</strong></div>
        <output>{cached ? formatReviewScore(cached) : failed ? '평가를 못 불러왔어' : '분석 중…'}</output></div>
      <TrialGraph base={base} path={value.path} scores={scores} />
      <p className="review-note">실전 {label} {formatReviewScore(base)}{isOver ? ' · ' + (position.isCheckmate() ? '체크메이트' : '무승부') : ''}</p>
      {reply?.length > 0 && <p className="review-note">엔진 추천: {reply.map(m => m.label).join('  ')}</p>}
      <div className="review-actions">
        <button type="button" onClick={() => change({ ...value, path: value.path.slice(0, -1) })}>시험 수 한 수 되돌리기</button>
        <button type="button" onClick={reset}>실전 위치로</button>
      </div>
    </section>}
  </>;
}
