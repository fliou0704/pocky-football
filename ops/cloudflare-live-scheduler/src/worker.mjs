export async function dispatch(env, fetcher = fetch) {
  if (env.SCHEDULER_ENABLED !== 'true') return {status:'disabled'};
  if (!env.GITHUB_DISPATCH_TOKEN) throw new Error('Missing GitHub dispatch credential');
  const targets = env.TARGETS;
  if (!Array.isArray(targets) || !targets.length || targets.some(target =>
      typeof target?.repository !== 'string' || typeof target?.slug !== 'string' ||
      !/^[a-z0-9-]+\/[a-z0-9_-][a-z0-9_.-]*$/i.test(target.repository) ||
      !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(target.slug)) ||
      new Set(targets.map(t => t.repository.toLowerCase())).size !== targets.length ||
      new Set(targets.map(t => t.slug)).size !== targets.length) {
    throw new Error('Invalid or duplicate scheduler targets');
  }
  const results = await Promise.allSettled(targets.map(async ({repository, slug}) => {
    const response = await fetcher(`https://api.github.com/repos/${repository}/actions/workflows/pages.yml/dispatches`, {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
      headers:{Authorization:`Bearer ${env.GITHUB_DISPATCH_TOKEN}`,Accept:'application/vnd.github+json',
        'Content-Type':'application/json','User-Agent':'FootballDashboardCron','X-GitHub-Api-Version':'2022-11-28'},
      body:JSON.stringify({ref:'main',inputs:{mode:'auto',expected_league:slug}})
    });
    // Never log a response body, headers, token or exception from the network layer.
    if (response.status !== 204) throw new Error(`GitHub dispatch HTTP ${response.status}`);
  }));
  const failed = targets.filter((_, i) => results[i].status === 'rejected');
  if (failed.length) throw new Error('GitHub dispatch failed for ' + failed.map(t => t.slug).join(', '));
  return {status:'accepted', count:targets.length};
}

export default {
  fetch() {return new Response('Not found',{status:404});},
  async scheduled(event,env) {
    try {
      const result = await dispatch(env);
      console.log(JSON.stringify({component:'football-dispatch',scheduledTime:event.scheduledTime,...result}));
    } catch (error) {
      console.error(error.message);
      throw error;
    }
  }
};
