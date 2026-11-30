/** Common English words that never count as "significant" for linking or shared-word matching. */
export const STOP_WORDS = new Set(
  `a about above after again against all almost also am among an and another any anyone anything are aren't around as at
  back be became because become been before being below between both but by can can't cannot could couldn't did didn't do
  does doesn't doing don't done down during each either else enough even ever every everything few first for from further
  get gets getting go goes going gone got had hadn't has hasn't have haven't having he her here hers herself him himself his
  how however i if in into is isn't it it's its itself just keep last least less let like made make many may maybe me might
  mine more most much must my myself need never new next no nor not nothing now of off often on once one only or other our
  ours ourselves out over own per put quite rather really said same say see seem seemed shall she should shouldn't since so
  some something still such sure take than that that's the their theirs them themselves then there there's these they
  thing things think this those though through thus to today too under until up upon us use used very want was wasn't way
  we well were weren't what when where whether which while who whom whose why will with within without won't would wouldn't
  yes yet you your yours yourself yourselves week day time also etc via`
    .split(/\s+/)
    .filter(Boolean),
)
