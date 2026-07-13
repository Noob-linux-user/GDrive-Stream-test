with open('js/app.js', 'r') as f:
    for i, line in enumerate(f):
        if '//  ' in line or '// ═══' in line:
            print(f"{i+1}: {line.strip()}")
