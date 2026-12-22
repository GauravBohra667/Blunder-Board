import { describeEval, formatEval, winChance } from '../../analysis/winprob';
import type { Color, PositionEval } from '../../types';

/** The strip beside the board: the more of it is white, the better for White. */
export function EvalBar({ evaluation, orientation }: { evaluation?: PositionEval; orientation: Color }) {
  const white = evaluation ? winChance(evaluation) : 50;
  const text = evaluation ? formatEval(evaluation) : '';
  const whiteLeads = white >= 50;
  // The number sits at the leading side's end of the bar.
  const atBottom = whiteLeads === (orientation === 'white');
  return (
    <div
      className={`evalbar evalbar-for-${orientation}`}
      role="img"
      aria-label={evaluation ? `Evaluation ${text}. ${describeEval(evaluation)}. White’s winning chance ${Math.round(white)}%.` : 'Not evaluated yet'}
      title={evaluation && describeEval(evaluation)}
    >
      <div className="evalbar-white" style={{ height: `${white}%` }} />
      <span className={`evalbar-text ${whiteLeads ? 'on-white' : 'on-black'} ${atBottom ? 'at-bottom' : 'at-top'}`}>{text}</span>
    </div>
  );
}
