$(document).ready(function () {
    /* 
        FlowMap V2 Script
        기능: 인증, 무한 캔버스, SVG 연결, 풀 그리드 캘린더
        구조: 전역/인증 -> 네비게이션 -> 캔버스 -> 캘린더 -> 지원센터
    */

    // =========================================
    // 1. 전역 변수 및 인증 (Global & Auth)
    // =========================================
    const usersKey = 'flowmap_users';
    let currentUser = localStorage.getItem('flowmap_current_user');

    // 로그인/회원가입 페이지 로직
    if ($('#auth-form').length) {
        let isLoginMode = true;

        // 모드 전환 (로그인 <-> 회원가입)
        $('#toggle-btn').click(function () {
            isLoginMode = !isLoginMode;
            if (isLoginMode) {
                $('#form-title').text('로그인');
                $('#submit-btn').text('로그인');
                $('#toggle-text').text('계정이 없으신가요?');
                $(this).text('회원가입');
            } else {
                $('#form-title').text('회원가입');
                $('#submit-btn').text('가입하기');
                $('#toggle-text').text('이미 계정이 있으신가요?');
                $(this).text('로그인');
            }
        });

        // 폼 제출 처리
        $('#auth-form').submit(function (e) {
            e.preventDefault();
            const id = $('#username').val().trim();
            const pw = $('#password').val().trim();
            if (!id || !pw) { alert('아이디와 비밀번호를 입력해주세요.'); return; }

            let users = JSON.parse(localStorage.getItem(usersKey)) || {};
            if (isLoginMode) {
                // 로그인
                if (users[id] && users[id] === pw) {
                    localStorage.setItem('flowmap_current_user', id);
                    window.location.href = 'index.html';
                } else { alert('아이디 또는 비밀번호가 일치하지 않습니다.'); }
            } else {
                // 회원가입
                if (users[id]) { alert('이미 존재하는 아이디입니다.'); }
                else {
                    users[id] = pw;
                    localStorage.setItem(usersKey, JSON.stringify(users));
                    alert('회원가입 성공! 로그인해주세요.');
                    $('#toggle-btn').click();
                }
            }
        });
    }

    // =========================================
    // 2. 네비게이션 처리 (Navigation)
    // =========================================
    function updateNav() {
        if (currentUser) {
            $('#auth-link').text('로그아웃').attr('href', '#');
            if ($('#welcome-msg').length === 0) {
                $('.logo').after(`<span id="welcome-msg" style="margin-left: 20px; font-size: 0.9rem; color: var(--accent-color); font-weight: 600;">${currentUser}님 환영합니다</span>`);
            }
        } else {
            $('#auth-link').text('로그인').attr('href', 'login.html');
            $('#welcome-msg').remove();
        }
    }
    updateNav();

    // 로그아웃 처리
    $(document).on('click', '#auth-link', function (e) {
        if (currentUser) {
            e.preventDefault();
            if (confirm('로그아웃 하시겠습니까?')) {
                localStorage.removeItem('flowmap_current_user');
                currentUser = null;
                window.location.href = 'login.html';
            }
        }
    });

    // =========================================
    // 3. 캔버스 기능 (Infinite Canvas)
    // =========================================
    if ($('#canvas-content').length) {
        // 사용자별 데이터 키 설정
        const notesKey = currentUser ? `flowmap_notes_${currentUser}` : 'flowmap_notes_guest';
        const linesKey = currentUser ? `flowmap_lines_${currentUser}` : 'flowmap_lines_guest';

        // 상태 변수
        let connections = []; // [{id, start, end}]

        // 초기 데이터 로드
        loadData();

        // 컨텍스트 메뉴 표시 (우클릭 또는 빈 공간 클릭)
        let clickX, clickY;
        $('#canvas-content').on('contextmenu click', function (e) {
            if ($(e.target).closest('.note').length) return;
            if (e.type === 'contextmenu' || (e.type === 'click' && !$(e.target).closest('.note').length)) {
                e.preventDefault();
                clickX = e.offsetX;
                clickY = e.offsetY;
                $('#context-menu').css({ top: e.pageY + 'px', left: e.pageX + 'px' }).fadeIn(100);
            }
        });

        // 메뉴 닫기
        $(document).on('click', function (e) {
            if (!$(e.target).closest('#context-menu').length) $('#context-menu').fadeOut(100);
        });

        // 메뉴에서 노트 추가
        $('#add-text-note').click(() => createNote(clickX, clickY, 'text'));
        $('#add-card-note').click(() => createNote(clickX, clickY, 'card'));

        // 노트 생성 함수
        function createNote(x, y, type, content = '', id = null, width = 200, height = 150) {
            const noteId = id || 'note-' + Date.now();
            const isCard = type === 'card';
            const styleClass = isCard ? 'card-style' : 'text-style';
            const headerHtml = `<div class="note-header"><span>${isCard ? 'Note' : '::: '}</span><span class="delete-btn">×</span></div>`;

            const noteHtml = `
                <div class="note ${styleClass}" id="${noteId}" style="left: ${x}px; top: ${y}px; width: ${width}px; height: ${height}px;">
                    ${headerHtml}
                    <textarea class="note-content" placeholder="내용 입력...">${content}</textarea>
                </div>
            `;

            $('#canvas-content').append(noteHtml);
            $('#context-menu').fadeOut(100);

            // 이벤트 초기화 (드래그, 리사이즈)
            initNoteEvents($(`#${noteId}`));

            if (!id) saveData(); // 새 노트일 경우 저장
        }

        // 노트 이벤트 초기화 함수 (상호작용 복구 핵심)
        function initNoteEvents($note) {
            const noteId = $note.attr('id');

            // 드래그 설정
            if ($note.data('ui-draggable')) $note.draggable('destroy');
            $note.draggable({
                containment: "#canvas-content",
                handle: ".note-header",
                drag: function () { updateLines(noteId); },
                stop: function () { saveData(); }
            });

            // 리사이즈 설정
            if ($note.data('ui-resizable')) $note.resizable('destroy');
            $note.resizable({
                minHeight: 50,
                minWidth: 100,
                resize: function () { updateLines(noteId); },
                stop: function () { saveData(); }
            });
        }

        // 노트 삭제 (연결된 선도 함께 삭제)
        $(document).on('click', '.delete-btn', function () {
            if (confirm('노트를 삭제하시겠습니까?')) {
                const noteId = $(this).closest('.note').attr('id');
                removeLinesForNote(noteId); // 연쇄 삭제
                $(this).closest('.note').remove();
                saveData();
            }
        });

        // 내용 변경 시 저장
        $(document).on('input', '.note-content', function () { saveData(); });

        // --- SVG 연결 기능 ---
        let isDrawing = false;
        let startNoteId = null;
        let tempLine = null;

        // Alt + 드래그로 선 그리기 시작
        $(document).on('mousedown', '.note', function (e) {
            if (e.altKey) {
                e.preventDefault();
                e.stopPropagation();
                isDrawing = true;
                startNoteId = $(this).attr('id');
                const startPos = getCenter(startNoteId);
                tempLine = createSVGLine(startPos.x, startPos.y, e.offsetX, e.offsetY, 'temp-line');
                $('#connection-layer').append(tempLine);
            }
        });

        // 마우스 이동 중 선 업데이트
        $('#canvas-content').on('mousemove', function (e) {
            if (isDrawing && tempLine) {
                tempLine.setAttribute('x2', e.offsetX);
                tempLine.setAttribute('y2', e.offsetY);
            }
        });

        // 마우스 놓으면 연결 완료
        $(document).on('mouseup', '.note', function (e) {
            if (isDrawing && startNoteId) {
                const endNoteId = $(this).attr('id');
                if (startNoteId !== endNoteId) {
                    addConnection(startNoteId, endNoteId);
                }
            }
            resetDrawing();
        });

        $(document).on('mouseup', function () { resetDrawing(); });

        function resetDrawing() {
            isDrawing = false;
            startNoteId = null;
            if (tempLine) { tempLine.remove(); tempLine = null; }
        }

        function getCenter(noteId) {
            const $el = $(`#${noteId}`);
            if (!$el.length) return { x: 0, y: 0 };
            const pos = $el.position();
            return { x: pos.left + $el.outerWidth() / 2, y: pos.top + $el.outerHeight() / 2 };
        }

        function createSVGLine(x1, y1, x2, y2, id) {
            const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
            line.setAttribute('x1', x1); line.setAttribute('y1', y1);
            line.setAttribute('x2', x2); line.setAttribute('y2', y2);
            line.setAttribute('class', 'connection-line');
            if (id) line.setAttribute('id', id);
            return line;
        }

        function addConnection(startId, endId) {
            // 중복 체크
            if (connections.some(c => (c.start === startId && c.end === endId) || (c.start === endId && c.end === startId))) return;

            const id = 'line_' + Date.now();
            connections.push({ id, start: startId, end: endId });

            renderLine({ id, start: startId, end: endId });
            saveData();
        }

        function renderLine(conn) {
            const startPos = getCenter(conn.start);
            const endPos = getCenter(conn.end);
            const line = createSVGLine(startPos.x, startPos.y, endPos.x, endPos.y, conn.id);
            $('#connection-layer').append(line);
        }

        function updateLines(noteId) {
            connections.forEach(conn => {
                if (conn.start === noteId || conn.end === noteId) {
                    const startPos = getCenter(conn.start);
                    const endPos = getCenter(conn.end);
                    const line = document.getElementById(conn.id);
                    if (line) {
                        line.setAttribute('x1', startPos.x); line.setAttribute('y1', startPos.y);
                        line.setAttribute('x2', endPos.x); line.setAttribute('y2', endPos.y);
                    }
                }
            });
        }

        function removeLinesForNote(noteId) {
            connections = connections.filter(conn => {
                if (conn.start === noteId || conn.end === noteId) {
                    $(`#${conn.id}`).remove();
                    return false; // 배열에서 제거
                }
                return true; // 유지
            });
        }

        // --- 데이터 저장 및 로드 ---
        function saveData() {
            // 노트 저장
            const notes = [];
            $('.note').each(function () {
                const $this = $(this);
                notes.push({
                    id: $this.attr('id'),
                    type: $this.hasClass('card-style') ? 'card' : 'text',
                    x: parseFloat($this.css('left')),
                    y: parseFloat($this.css('top')),
                    w: $this.width(),
                    h: $this.height(),
                    content: $this.find('.note-content').val()
                });
            });
            localStorage.setItem(notesKey, JSON.stringify(notes));

            // 선 저장
            localStorage.setItem(linesKey, JSON.stringify(connections));
        }

        function loadData() {
            // 노트 로드
            const notes = JSON.parse(localStorage.getItem(notesKey));
            if (notes) {
                notes.forEach(n => createNote(n.x, n.y, n.type, n.content, n.id, n.w, n.h));
            }

            // 선 로드
            const lines = JSON.parse(localStorage.getItem(linesKey));
            if (lines) {
                connections = lines;
                connections.forEach(conn => {
                    // 양쪽 노트가 모두 존재할 때만 렌더링
                    if ($(`#${conn.start}`).length && $(`#${conn.end}`).length) {
                        renderLine(conn);
                    }
                });
            }
        }
    }

    // =========================================
    // 4. 자료실 기능 (Share / Resource Library)
    // =========================================
    if ($('#file-grid').length) {
        const filesKey = currentUser ? `flowmap_files_${currentUser}` : 'flowmap_files_guest';
        let files = JSON.parse(localStorage.getItem(filesKey)) || [];

        // 초기 렌더링
        renderFiles('all');

        // 필터링
        $('.filter-btn').click(function () {
            $('.filter-btn').removeClass('active');
            $(this).addClass('active');
            renderFiles($(this).data('filter'));
        });

        function renderFiles(filter) {
            const $grid = $('#file-grid');
            $grid.empty();

            const filteredFiles = files.filter(f => {
                if (filter === 'all') return true;
                if (filter === 'image') return f.type.startsWith('image/');
                if (filter === 'zip') return f.name.endsWith('.zip') || f.type.includes('zip') || f.type.includes('compressed');
                return true;
            });

            if (filteredFiles.length === 0) {
                $grid.append('<p style="grid-column: 1/-1; text-align:center; color:#b2bec3; padding: 2rem;">업로드된 파일이 없습니다.</p>');
                return;
            }

            filteredFiles.forEach((file, index) => {
                let previewHtml = '';
                if (file.type.startsWith('image/') && file.data) {
                    previewHtml = `<img src="${file.data}" alt="${file.name}">`;
                } else {
                    previewHtml = `<div class="file-icon">${file.name.endsWith('.zip') ? '📦' : '📄'}</div>`;
                }

                const fileCard = `
                    <div class="file-card">
                        <div class="file-preview">
                            ${previewHtml}
                        </div>
                        <div class="file-info">
                            <div class="file-name" title="${file.name}">${file.name}</div>
                            <div class="file-meta">
                                <span>${file.size}</span>
                                <span>${file.date}</span>
                            </div>
                        </div>
                        <div class="file-actions">
                            <button class="file-btn" onclick="alert('다운로드 시뮬레이션: ${file.name}')">⬇ 다운</button>
                            <button class="file-btn delete" data-index="${index}">🗑 삭제</button>
                        </div>
                    </div>
                `;
                $grid.append(fileCard);
            });
        }

        // 파일 삭제
        $(document).on('click', '.file-btn.delete', function () {
            if (confirm('파일을 삭제하시겠습니까?')) {
                const index = $(this).data('index');
                // 실제 인덱스를 찾기 위해(필터링 되었을 수 있음) data-id 등을 쓰는게 좋지만 간소화
                // 여기서는 렌더링 시점의 인덱스와 files 배열 인덱스가 다를 수 있음.
                // 편의상 id를 부여하거나, 여기서는 간단히 리스트 전체를 다시 찾지 않고
                // filter된 상태에서의 삭제는 복잡하므로 간단히 구현:
                // -> 개선: 파일 객체에 ID 부여
                const fileName = $(this).closest('.file-card').find('.file-name').text();
                files = files.filter(f => f.name !== fileName); // 이름으로 삭제 (중복 이름 문제 가능성 있지만 Mocking이므로 허용)

                saveData();

                // 현재 활성 필터 유지
                const currentFilter = $('.filter-btn.active').data('filter');
                renderFiles(currentFilter);
            }
        });

        function saveData() {
            localStorage.setItem(filesKey, JSON.stringify(files));
        }

        // --- 파일 업로드 처리 ---
        const $dropZone = $('#drop-zone');
        const $fileInput = $('#file-input');

        $dropZone.on('click', () => $fileInput.click());

        $dropZone.on('dragover', (e) => {
            e.preventDefault();
            $dropZone.addClass('dragover');
        });

        $dropZone.on('dragleave drop', (e) => {
            e.preventDefault();
            $dropZone.removeClass('dragover');
        });

        $dropZone.on('drop', (e) => {
            const droppedFiles = e.originalEvent.dataTransfer.files;
            handleFiles(droppedFiles);
        });

        $fileInput.on('change', (e) => {
            handleFiles(e.target.files);
            $fileInput.val(''); // 초기화
        });

        function handleFiles(fileList) {
            Array.from(fileList).forEach(file => {
                const reader = new FileReader();

                reader.onload = function (e) {
                    const fileData = {
                        name: file.name,
                        type: file.type,
                        size: formatSize(file.size),
                        date: new Date().toLocaleDateString(),
                        data: file.type.startsWith('image/') ? e.target.result : null // 이미지만 데이터 저장 (용량 주의)
                    };

                    // 로컬스토리지 용량 제한 방지를 위해 너무 큰 이미지는 제외하거나 경고할 수 있음
                    // 여기서는 Mocking이므로 단순 처리
                    try {
                        files.push(fileData);
                        saveData();
                    } catch (err) {
                        alert('저장 공간이 부족하여 파일을 저장할 수 없습니다.');
                        files.pop();
                    }

                    // 마지막에 한 번만 렌더링하지 않고 개별 추가 시 렌더링 (간단히)
                    if (files.length > 0) {
                        const currentFilter = $('.filter-btn.active').data('filter');
                        renderFiles(currentFilter);
                    }
                };

                // 이미지인 경우 Base64로 읽기, 아니면 그냥 메타데이터만 저장
                if (file.type.startsWith('image/')) {
                    reader.readAsDataURL(file);
                } else {
                    // 이미지가 아니면 reader.onload 강제 호출 (data 없이)
                    const fileData = {
                        name: file.name,
                        type: file.type,
                        size: formatSize(file.size),
                        date: new Date().toLocaleDateString(),
                        data: null
                    };
                    files.push(fileData);
                    saveData();
                    const currentFilter = $('.filter-btn.active').data('filter');
                    renderFiles(currentFilter);
                }
            });
        }

        function formatSize(bytes) {
            if (bytes === 0) return '0 B';
            const k = 1024;
            const sizes = ['B', 'KB', 'MB', 'GB'];
            const i = Math.floor(Math.log(bytes) / Math.log(k));
            return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
        }
    }

    // =========================================
    // 5. 지원센터 기능 (Support)
    // =========================================
    if ($('.faq-question').length) {
        $('.faq-question').click(function () {
            $(this).next('.faq-answer').slideToggle(300);
            $(this).find('span').text((_, text) => text === "▼" ? "▲" : "▼");
        });
    }
});
