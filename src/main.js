import './assets/main.css'

import { createApp } from 'vue'
import PNP from 'vue-pick-n-plop'
import 'vue-pick-n-plop/style.css'
import 'vue-omni-browser/style.css'
import App from './App.vue'

createApp(App).use(PNP).mount('#app')
