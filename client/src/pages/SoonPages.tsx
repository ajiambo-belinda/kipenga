import ComingSoon from '../components/ComingSoon'


export function Referees() {
  return (
    <ComingSoon
      title="Referees"
      summary="Neutral statistics about match officials."
      willDo={[
        'Show cards per match for each referee.',
        'Show how often VAR changed a decision, once VAR data is available.',
        'Show the number of matches next to every figure, and make no claims of bias.',
      ]}
      needs="Referee names for each match. The historical Premier League files include a referee column that we have not imported yet."
    />
  )
}
