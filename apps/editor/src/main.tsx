import { render } from "@solidjs/web";
import { App } from "./app.tsx";
import "./fonts.css";
import "./style.css";
import "./frame.css";
import "./folders.css";
import "./events.css";
import "./event-lines.css";
import "./event-sections.css";
import "./new-project.css";
import "./home.css";

const root = document.querySelector("#app");
if (root === null) throw new Error("index.html has no #app element");
render(() => <App />, root);
