import React from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { evaluationToChartValue, formatEvaluation } from './utils/engineEvaluation';

function EvaluationTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;

  return (
    <div className="evaluation-tooltip">
      <span>{label === 0 ? 'Start position' : `Ply ${label}`}</span>
      <strong>{point.displayScore}</strong>
      <small>Depth {point.depth}</small>
    </div>
  );
}

export default function EvaluationGraph({ history }) {
  const chartData = history.map(point => ({
    ...point,
    value: evaluationToChartValue(point),
    displayScore: formatEvaluation(point.cp, point.mate),
  }));

  return (
    <section className="evaluation-history" aria-label="White perspective evaluation history">
      <div className="evaluation-history-heading">
        <h3>Evaluation history</h3>
        <span>White perspective</span>
      </div>

      {chartData.length > 0 ? (
        <>
          <ol className="visually-hidden">
            {chartData.map(point => (
              <li key={point.ply}>
                Ply {point.ply}: {point.displayScore}, depth {point.depth}
              </li>
            ))}
          </ol>
          <div className="evaluation-chart">
            <ResponsiveContainer width="100%" height={170}>
              <LineChart data={chartData} margin={{ top: 8, right: 8, bottom: 2, left: -18 }}>
                <CartesianGrid stroke="#dfe8e4" strokeDasharray="3 3" />
                <XAxis dataKey="ply" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis
                  domain={[-1000, 1000]}
                  ticks={[-1000, -500, 0, 500, 1000]}
                  tickFormatter={value => `${value / 100}`}
                  tick={{ fontSize: 11 }}
                />
                <ReferenceLine y={0} stroke="#82918c" />
                <Tooltip content={<EvaluationTooltip />} />
                <Line
                  type="linear"
                  dataKey="value"
                  stroke="#1d6558"
                  strokeWidth={2}
                  dot={{ r: 2.5, fill: '#1d6558' }}
                  activeDot={{ r: 4 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      ) : (
        <p className="muted evaluation-empty">Waiting for the first evaluation...</p>
      )}

      <p className="evaluation-caption">Positive values favor White; negative values favor Black.</p>
    </section>
  );
}
