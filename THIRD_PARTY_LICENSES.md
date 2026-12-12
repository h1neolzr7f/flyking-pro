# Third-Party Licenses & Scientific Data Attribution

FlyKing Pro integrates and builds upon the following permissively licensed open-source software and open scientific connectome datasets:

---

## 1. `DenisSergeevitch/desktop-fly` (MIT License)
- **Source**: https://github.com/DenisSergeevitch/desktop-fly
- **Components integrated**: 3D Three.js articulated *Drosophila melanogaster* body builder & kinematics (`flymodel.js`, `legdynamics.js`, `util.js`) and WebGL additive-blending 3D whole-brain point-cloud / flash-pool / raycaster stimulation renderer architecture (`brain.js`, `overlay.js`).
- **License**:
```text
MIT License

Copyright (c) 2026 Denis Shiryaev

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 2. Janelia / Google MaleCNS v1.0 *Drosophila* Connectome (CC BY 4.0)
- **Source**: https://male-cns.janelia.org/download/ (`body-annotations-male-cns-v1.0-minconf-0.5.feather` & extracted visual-motor connectomes)
- **License**: Creative Commons Attribution 4.0 International (CC BY 4.0)
- **Attribution**: MaleCNS collaboration — FlyEM / HHMI Janelia Research Campus, University of Cambridge, MRC Laboratory of Molecular Biology, and Google Research.
- **Note**: FlyKing Pro uses ONLY CC BY 4.0 MaleCNS v1.0 coordinates and connectomes (no FlyWire CC BY-NC data is bundled).
