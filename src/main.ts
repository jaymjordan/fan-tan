import "./style.css"
import { boot } from "./game/engine"

const root = document.querySelector<HTMLElement>("#app")
if (root) boot(root)
