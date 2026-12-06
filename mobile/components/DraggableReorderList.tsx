import React, { useRef, useState } from 'react';
import { View, Animated, PanResponder } from 'react-native';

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
 * Pure React Native (PanResponder + Animated) drag-and-drop reorderable list.
 * Requires zero native modules, making it 100% compatible with EAS OTA updates.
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

    const getAverageHeight = () => {
        const vals = Object.values(rowHeightsRef.current).filter((h) => h > 0);
        if (vals.length === 0) return 60;
        return vals.reduce((a, b) => a + b, 0) / vals.length;
    };

    const createRowPanResponder = (index: number) =>
        PanResponder.create({
            onStartShouldSetPanResponder: () => true,
            onMoveShouldSetPanResponder: () => true,
            onPanResponderGrant: () => {
                activeFromRef.current = index;
                activeHoverRef.current = index;
                setDraggingIdx(index);
                setHoverIdx(index);
                panY.setValue(0);
                onDragActiveChange?.(true);
            },
            onPanResponderMove: (_evt, gestureState) => {
                panY.setValue(gestureState.dy);
                const avgH = getAverageHeight();
                const deltaRows = Math.round(gestureState.dy / avgH);
                const nextIdx = Math.max(0, Math.min(data.length - 1, index + deltaRows));
                if (nextIdx !== activeHoverRef.current) {
                    activeHoverRef.current = nextIdx;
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
                onDragActiveChange?.(false);
                if (from !== null && to !== null && from !== to) {
                    onReorder(from, to);
                }
            },
            onPanResponderTerminate: () => {
                activeFromRef.current = null;
                activeHoverRef.current = null;
                setDraggingIdx(null);
                setHoverIdx(null);
                panY.setValue(0);
                onDragActiveChange?.(false);
            },
        });

    return (
        <View>
            {data.map((item, idx) => {
                const isDragging = draggingIdx === idx;
                const isDropTarget = draggingIdx !== null && hoverIdx === idx && draggingIdx !== idx;
                const panResponder = createRowPanResponder(idx);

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
                                      elevation: 8,
                                      shadowColor: '#000',
                                      shadowOpacity: 0.18,
                                      shadowRadius: 8,
                                  }
                                : isDropTarget
                                ? {
                                      borderTopWidth: 2,
                                      borderTopColor: '#7c3aed',
                                      paddingTop: 2,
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
