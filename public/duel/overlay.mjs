import {connect} from './net.mjs';import {view} from './view.mjs';const render=view(document.querySelector('#stage'),{audio:new URLSearchParams(location.search).get('mute')!=='1'});connect(render);
