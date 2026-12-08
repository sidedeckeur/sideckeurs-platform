// V3.1 is local only. Do not expose the old unauthenticated V3 routes.
export default {fetch(){return new Response('V3.1: deployment disabled until cloud authentication is implemented.',{status:503})}};
export class Tournament {fetch(){return new Response('Disabled',{status:503})}}
export class Profile {fetch(){return new Response('Disabled',{status:503})}}
