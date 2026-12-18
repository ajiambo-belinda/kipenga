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

export function AskKipenga() {
  return (
    <ComingSoon
      title="Ask Kipenga"
      summary="Ask questions about teams and matches and get answers built from real data."
      willDo={[
        "Answer only from Kipenga's own match data, and name the data used.",
        'Handle questions such as how two teams have done head to head, or whether a team has improved.',
        'Say "I don\'t have that data" when something is not available.',
      ]}
      needs="An Anthropic API key, kept on the server, and a set of data tools that the assistant is allowed to use: head-to-head, team form and season summaries."
    />
  )
}