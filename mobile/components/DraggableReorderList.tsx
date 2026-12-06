import React, { useEffect, useRef, useState } from 'react';
import { View, Animated, PanResponder, LayoutAnimation, Platform, UIManager } from 'react-native';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
    UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface DraggableReorderListProps<T> {
    data: T[];
    keyExtractor: (item: T, index: number) => string;
    onReorder: (fromIndex: number, toIndex: number) => void;
    onDragActiveChange?: (active: boolean) => void;
    renderItem: (params: {
        item: T;
        index: number;
        isDragging: boolean;
        isDropTarget: boolean;
        dragHandlers: any;
    }) => React.ReactNode;
}

/**
 * Smooth pure-RN (PanResponder + Animated) drag-and-drop reorderable list.
 * - Memoizes PanResponders so re-renders mid-drag never drop the gesture.
 * - Blocks parent ScrollView from stealing touches (`onPanResponderTerminationRequest: false`).
 * - Shifts sibling rows live while dragging for tactile feedback.
 */
function DraggableReorderList<T>({
    data,
    keyExtractor,
    onReorder,
    onDragActiveChange,
    renderItem,
}: DraggableReorderListProps<T>) {
    const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
    const [hoverIdx, setHoverIdx] = useState<number | null>(null);

    const panY = useRef(new Animated.Value(0)).current;
    const rowHeightsRef = useRef<Record<number, number>>({});
    const activeFromRef = useRef<number | null>(null);
    const activeHoverRef = useRef<number | null>(null);

    const dataLenRef = useRef<number>(data.length);
    const onReorderRef = useRef(onReorder);
    const onDragActiveRef = useRef(onDragActiveChange);
    useEffect(() => {
        dataLenRef.current = data.length;
    }, [data.length]);
    useEffect(() => {
        onReorderRef.current = onReorder;
    }, [onReorder]);
    useEffect(() => {
        onDragActiveRef.current = onDragActiveChange;
    }, [onDragActiveChange]);

    const panRespondersRef = useRef<Record<number, ReturnType<typeof PanResponder.create>>>({});

    const getAverageHeight = () => {
        const vals = Object.values(rowHeightsRef.current).filter((h) => h > 0);
        if (vals.length === 0) return 60;
        return vals.reduce((a, b) => a + b, 0) / vals.length;
    };

    const getPanResponder = (index: number) => {
        if (!panRespondersRef.current[index]) {
            panRespondersRef.current[index] = PanResponder.create({
                onStartShouldSetPanResponder: () => true,
                onStartShouldSetPanResponderCapture: () => true,
                onMoveShouldSetPanResponder: () => true,
                onMoveShouldSetPanResponderCapture: () => true,
                onPanResponderTerminationRequest: () => false,
                onShouldBlockNativeResponder: () => true,
                onPanResponderGrant: () => {
                    activeFromRef.current = index;
                    activeHoverRef.current = index;
                    panY.setValue(0);
                    setDraggingIdx(index);
                    setHoverIdx(index);
                    onDragActiveRef.current?.(true);
                },
                onPanResponderMove: (_evt, gestureState) => {
                    panY.setValue(gestureState.dy);
                    const avgH = getAverageHeight();
                    const deltaRows = Math.round(gestureState.dy / avgH);
                    const maxIdx = Math.max(0, dataLenRef.current - 1);
                    const nextIdx = Math.max(0, Math.min(maxIdx, index + deltaRows));
                    if (nextIdx !== activeHoverRef.current) {
                        activeHoverRef.current = nextIdx;
                        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                        setHoverIdx(nextIdx);
                    }
                },
                onPanResponderRelease: () => {
                    const from = activeFromRef.current;
                    const to = activeHoverRef.current;
                    activeFromRef.current = null;
                    activeHoverRef.current = null;
                    setDraggingIdx(null);
                    setHoverIdx(null);
                    panY.setValue(0);
                    onDragActiveRef.current?.(false);
                    if (from !== null && to !== null && from !== to) {
                        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                        onReorderRef.current(from, to);
                    }
                },
                onPanResponderTerminate: () => {
                    activeFromRef.current = null;
                    activeHoverRef.current = null;
                    setDraggingIdx(null);
                    setHoverIdx(null);
                    panY.setValue(0);
                    onDragActiveRef.current?.(false);
                },
            });
        }
        return panRespondersRef.current[index];
    };

    const avgRowH = getAverageHeight();

    return (
        <View>
            {data.map((item, idx) => {
                const isDragging = draggingIdx === idx;
                const isDropTarget = draggingIdx !== null && hoverIdx === idx && draggingIdx !== idx;
                const panResponder = getPanResponder(idx);

                let siblingShiftY = 0;
                if (draggingIdx !== null && hoverIdx !== null && !isDragging) {
                    if (draggingIdx < hoverIdx && idx > draggingIdx && idx <= hoverIdx) {
                        siblingShiftY = -avgRowH;
                    } else if (draggingIdx > hoverIdx && idx < draggingIdx && idx >= hoverIdx) {
                        siblingShiftY = avgRowH;
                    }
                }

                return (
                    <Animated.View
                        key={keyExtractor(item, idx)}
                        onLayout={(e) => {
                            rowHeightsRef.current[idx] = e.nativeEvent.layout.height;
                        }}
                        style={
                            isDragging
                                ? {
                                      transform: [{ translateY: panY }, { scale: 1.02 }],
                                      zIndex: 999,
                                      elevation: 10,
                                      shadowColor: '#000',
                                      shadowOpacity: 0.2,
                                      shadowRadius: 10,
                                  }
                                : siblingShiftY !== 0
                                ? {
                                      transform: [{ translateY: siblingShiftY }],
                                  }
                                : undefined
                        }
                    >
                        {renderItem({
                            item,
                            index: idx,
                            isDragging,
                            isDropTarget,
                            dragHandlers: panResponder.panHandlers,
                        })}
                    </Animated.View>
                );
            })}
        </View>
    );
}

export default DraggableReorderList;
