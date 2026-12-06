import ComingSoon from '../components/ComingSoon'

export function VarRoom() {
  return (
    <ComingSoon
      title="VAR Room"
      summary="Follow every VAR check as it happens, with the Law explained."
      willDo={[
        'List VAR checks in each match: goal checks, penalties and red cards.',
        'Show the outcome of each check and the Law of the Game behind it.',
        'Explain each decision in plain language.',
      ]}
      needs="Live match events from the data provider. The free plan only returns events for past seasons, so this needs a paid plan. VAR data also exists only for leagues that use VAR."
    />
  )
}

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

export function FanJury() {
  return (
    <ComingSoon
      title="Fan Jury"
      summary="Vote on controversial decisions, then compare your verdict with the official outcome."
      willDo={[
        'Let fans vote on a decision before they see the official result.',
        'Show how the crowd compared with the officials.',
        'Keep fan opinion clearly separate from official outcomes.',
      ]}
      needs="VAR incident data first, and user accounts, so that each person can vote only once."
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