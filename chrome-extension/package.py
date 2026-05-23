"""Package the Chrome extension into a ZIP ready for Chrome Web Store submission."""
import zipfile
import os
import shutil

EXCLUDE_FILES = {
    'generate_icons.py', 'STORE_LISTING.md', 'privacy-policy.html',
    'package.py', 'package.json', 'package-lock.json'
}
EXCLUDE_DIRS = {'__pycache__', '.git', 'node_modules', 'tests'}
OUTPUT        = '../wikipedia-policy-verifier.zip'

def build():
    if os.path.exists(OUTPUT):
        os.remove(OUTPUT)

    added = []
    with zipfile.ZipFile(OUTPUT, 'w', zipfile.ZIP_DEFLATED) as zf:
        for root, dirs, files in os.walk('.'):
            dirs[:] = [d for d in dirs if d not in EXCLUDE_DIRS]
            for file in files:
                if file in EXCLUDE_FILES:
                    continue
                path = os.path.join(root, file)
                arcname = os.path.relpath(path, '.')
                zf.write(path, arcname)
                added.append(arcname)

    size_kb = os.path.getsize(OUTPUT) / 1024
    print(f'Packaged {len(added)} files -> {os.path.abspath(OUTPUT)} ({size_kb:.1f} KB)')
    for f in sorted(added):
        print(f'  {f}')

if __name__ == '__main__':
    build()
