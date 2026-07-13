import os

with open('js/app.js', 'r') as f:
    lines = f.readlines()

def extract_section(start_marker, end_marker):
    start_idx = -1
    end_idx = -1
    for i, line in enumerate(lines):
        if start_marker in line:
            start_idx = i - 1 # Include the // === line above
        if end_marker in line and start_idx != -1:
            end_idx = i - 1 # up to the next // === line
            break
            
    if start_idx == -1: return []
    if end_idx == -1: end_idx = len(lines)
    
    extracted = lines[start_idx:end_idx]
    # Remove from lines
    del lines[start_idx:end_idx]
    return extracted

sw_lines = extract_section('SERVICE WORKER', 'DETAILS MODAL')
modal_lines1 = extract_section('DETAILS MODAL', 'PLAYLIST MODAL')
modal_lines2 = extract_section('PLAYLIST MODAL', 'QUEUE DRAWER')
queue_lines = extract_section('QUEUE DRAWER', 'PLAYER BAR UI')
player_bar_lines = extract_section('PLAYER BAR UI', 'EVENT LISTENERS')

# Write sw-register.js
with open('js/sw-register.js', 'w') as f:
    f.write("import { $, showToast } from './utils.js';\n\n")
    f.writelines(sw_lines)

# Write ui/modals.js
with open('js/ui/modals.js', 'w') as f:
    f.write("import { $, esc, showToast, log } from '../utils.js';\n")
    f.write("import * as player from '../player.js';\n\n")
    f.writelines(modal_lines1 + modal_lines2)

# Write ui/queue.js
with open('js/ui/queue.js', 'w') as f:
    f.write("import { $, esc } from '../utils.js';\n")
    f.write("import * as player from '../player.js';\n\n")
    f.writelines(queue_lines)

# Write ui/player-bar.js
with open('js/ui/player-bar.js', 'w') as f:
    f.write("import { $, esc, formatTime } from '../utils.js';\n")
    f.write("import * as player from '../player.js';\n\n")
    f.writelines(player_bar_lines)

# Re-add imports to app.js
import_lines = [
    "import './sw-register.js';\n",
    "import './ui/modals.js';\n",
    "import './ui/queue.js';\n",
    "import './ui/player-bar.js';\n"
]

for i, line in enumerate(lines):
    if line.startswith('import '):
        lines.insert(i, "".join(import_lines))
        break

with open('js/app.js', 'w') as f:
    f.writelines(lines)

